package com.agroai.repository;

import com.agroai.config.FirebaseConfig;
import com.agroai.exception.DatabaseUnavailableException;
import com.google.cloud.firestore.DocumentReference;
import com.google.cloud.firestore.DocumentSnapshot;
import com.google.cloud.firestore.Firestore;
import com.google.cloud.firestore.Transaction;
import com.google.firebase.cloud.FirestoreClient;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

/** Server-only repository for device registrations and their field binding locks. */
@Repository
public class IoTDeviceRepository {
    private static final java.time.Duration PENDING_REGISTRATION_TTL = java.time.Duration.ofMinutes(5);
    private final FirebaseConfig firebaseConfig;
    private final Map<String, Map<String, Object>> devices = new ConcurrentHashMap<>();
    private final Map<String, String> fieldBindings = new ConcurrentHashMap<>();

    public IoTDeviceRepository(FirebaseConfig firebaseConfig) { this.firebaseConfig = firebaseConfig; }

    public void register(String farmId, String fieldId, String deviceId, String secretHash) {
        prepareRegistration(farmId, fieldId, deviceId, secretHash);
        activate(farmId, fieldId, deviceId);
    }

    /** Reserves the field binding without allowing the device to authenticate until field creation commits. */
    public void prepareRegistration(String farmId, String fieldId, String deviceId, String secretHash) {
        String bindingId = bindingId(farmId, fieldId);
        if (firebaseConfig.isInitialized()) {
            try {
                Firestore db = FirestoreClient.getFirestore();
                db.runTransaction(tx -> {
                    DocumentReference binding = db.collection("iot_device_bindings").document(bindingId);
                    DocumentReference device = db.collection("iot_devices").document(deviceId);
                    DocumentSnapshot prior = tx.get(binding).get();
                    DocumentReference priorDevice = null;
                    DocumentSnapshot priorDeviceSnapshot = null;
                    if (prior.exists() && Boolean.TRUE.equals(prior.getBoolean("active"))) {
                        String priorId = prior.getString("deviceId");
                        if (priorId != null) {
                            priorDevice = db.collection("iot_devices").document(priorId);
                            priorDeviceSnapshot = tx.get(priorDevice).get();
                        }
                        String state = priorDeviceSnapshot == null ? "ACTIVE" : priorDeviceSnapshot.getString("status");
                        if ("ACTIVE".equals(state) || ("PENDING".equals(state) && !isExpired(priorDeviceSnapshot.getString("registeredAt")))) {
                            throw new IllegalStateException("This IoT field already has an active or pending device registration");
                        }
                    }
                    if (priorDevice != null && priorDeviceSnapshot != null && priorDeviceSnapshot.exists()) {
                        tx.update(priorDevice, "status", "ABANDONED", "abandonedAt", Instant.now().toString());
                    }
                    tx.create(device, deviceDocument(farmId, fieldId, deviceId, secretHash, "PENDING"));
                    tx.set(binding, Map.of("farmId", farmId, "fieldId", fieldId, "deviceId", deviceId, "active", true));
                    return null;
                }).get();
            } catch (Exception e) {
                if (hasMessage(e, "active or pending device registration")) throw new IllegalStateException("This IoT field already has an active or pending device registration");
                throw new DatabaseUnavailableException("Unable to register IoT device", e);
            }
            return;
        }
        synchronized (fieldBindings) {
            String priorId = fieldBindings.get(bindingId);
            Map<String, Object> prior = priorId == null ? null : devices.get(priorId);
            if (prior != null) {
                String state = String.valueOf(prior.get("status"));
                if ("ACTIVE".equals(state) || ("PENDING".equals(state) && !isExpired((String) prior.get("registeredAt")))) {
                    throw new IllegalStateException("This IoT field already has an active or pending device registration");
                }
                prior.put("status", "ABANDONED");
                prior.put("abandonedAt", Instant.now().toString());
            }
            devices.put(deviceId, deviceDocument(farmId, fieldId, deviceId, secretHash, "PENDING"));
            fieldBindings.put(bindingId, deviceId);
        }
    }

    /** Activates a prepared registration after the corresponding IoT field has been created. */
    public void activate(String farmId, String fieldId, String deviceId) {
        String bindingId = bindingId(farmId, fieldId);
        if (firebaseConfig.isInitialized()) {
            try {
                Firestore db = FirestoreClient.getFirestore();
                db.runTransaction(tx -> {
                    DocumentReference binding = db.collection("iot_device_bindings").document(bindingId);
                    DocumentReference device = db.collection("iot_devices").document(deviceId);
                    DocumentSnapshot bindingSnapshot = tx.get(binding).get();
                    DocumentSnapshot deviceSnapshot = tx.get(device).get();
                    if (!bindingSnapshot.exists() || !Boolean.TRUE.equals(bindingSnapshot.getBoolean("active"))
                            || !deviceId.equals(bindingSnapshot.getString("deviceId")) || !deviceSnapshot.exists()
                            || !"PENDING".equals(deviceSnapshot.getString("status"))) {
                        throw new IllegalStateException("IoT device registration is no longer pending for this field");
                    }
                    tx.update(device, "status", "ACTIVE", "activatedAt", Instant.now().toString());
                    return null;
                }).get();
            } catch (Exception e) {
                if (hasMessage(e, "no longer pending")) throw new IllegalStateException("IoT device registration is no longer pending for this field");
                throw new DatabaseUnavailableException("Unable to activate IoT device", e);
            }
            return;
        }
        synchronized (fieldBindings) {
            if (!deviceId.equals(fieldBindings.get(bindingId))) throw new IllegalStateException("IoT device registration is no longer pending for this field");
            Map<String, Object> device = devices.get(deviceId);
            if (device == null || !"PENDING".equals(device.get("status"))) throw new IllegalStateException("IoT device registration is no longer pending for this field");
            device.put("status", "ACTIVE");
            device.put("activatedAt", Instant.now().toString());
        }
    }

    /** Idempotently disables an unactivated reservation when field creation fails. */
    public void cancelPending(String farmId, String fieldId, String deviceId) {
        String bindingId = bindingId(farmId, fieldId);
        if (firebaseConfig.isInitialized()) {
            try {
                Firestore db = FirestoreClient.getFirestore();
                db.runTransaction(tx -> {
                    DocumentReference binding = db.collection("iot_device_bindings").document(bindingId);
                    DocumentReference device = db.collection("iot_devices").document(deviceId);
                    DocumentSnapshot bindingSnapshot = tx.get(binding).get();
                    DocumentSnapshot deviceSnapshot = tx.get(device).get();
                    if (deviceSnapshot.exists() && "PENDING".equals(deviceSnapshot.getString("status"))) {
                        tx.update(device, "status", "FAILED", "failedAt", Instant.now().toString());
                        if (bindingSnapshot.exists() && deviceId.equals(bindingSnapshot.getString("deviceId"))) tx.update(binding, "active", false);
                    }
                    return null;
                }).get();
            } catch (Exception e) { throw new DatabaseUnavailableException("Unable to cancel pending IoT device registration", e); }
            return;
        }
        synchronized (fieldBindings) {
            Map<String, Object> device = devices.get(deviceId);
            if (device != null && "PENDING".equals(device.get("status"))) {
                device.put("status", "FAILED");
                device.put("failedAt", Instant.now().toString());
            }
        }
    }

    public void replace(String farmId, String fieldId, String deviceId, String secretHash) {
        String bindingId = bindingId(farmId, fieldId);
        if (firebaseConfig.isInitialized()) {
            try {
                Firestore db = FirestoreClient.getFirestore();
                db.runTransaction(tx -> {
                    DocumentReference binding = db.collection("iot_device_bindings").document(bindingId);
                    DocumentSnapshot prior = tx.get(binding).get();
                    if (prior.exists() && Boolean.TRUE.equals(prior.getBoolean("active"))) {
                        String oldId = prior.getString("deviceId");
                        if (oldId != null) tx.update(db.collection("iot_devices").document(oldId), "status", "REVOKED", "revokedAt", Instant.now().toString());
                    }
                    tx.create(db.collection("iot_devices").document(deviceId), deviceDocument(farmId, fieldId, deviceId, secretHash));
                    tx.set(binding, Map.of("farmId", farmId, "fieldId", fieldId, "deviceId", deviceId, "active", true));
                    return null;
                }).get();
            } catch (Exception e) { throw new DatabaseUnavailableException("Unable to replace IoT device", e); }
            return;
        }
        synchronized (fieldBindings) {
            String oldId = fieldBindings.get(bindingId);
            if (oldId != null) devices.computeIfPresent(oldId, (id, doc) -> withStatus(doc, "REVOKED"));
            devices.put(deviceId, deviceDocument(farmId, fieldId, deviceId, secretHash));
            fieldBindings.put(bindingId, deviceId);
        }
    }

    public void revoke(String farmId, String fieldId) {
        String bindingId = bindingId(farmId, fieldId);
        if (firebaseConfig.isInitialized()) {
            try {
                Firestore db = FirestoreClient.getFirestore();
                db.runTransaction(tx -> {
                    DocumentReference binding = db.collection("iot_device_bindings").document(bindingId);
                    DocumentSnapshot value = tx.get(binding).get();
                    if (value.exists() && Boolean.TRUE.equals(value.getBoolean("active"))) {
                        String id = value.getString("deviceId");
                        if (id != null) tx.update(db.collection("iot_devices").document(id), "status", "REVOKED", "revokedAt", Instant.now().toString());
                        tx.update(binding, "active", false);
                    }
                    return null;
                }).get();
            } catch (Exception e) { throw new DatabaseUnavailableException("Unable to revoke IoT device", e); }
            return;
        }
        synchronized (fieldBindings) {
            String id = fieldBindings.get(bindingId);
            if (id != null) devices.computeIfPresent(id, (key, doc) -> withStatus(doc, "REVOKED"));
        }
    }

    public Optional<Map<String, Object>> findActive(String deviceId) {
        Map<String, Object> value = read("iot_devices", deviceId);
        if (value == null || !"ACTIVE".equals(value.get("status"))) return Optional.empty();
        String binding = bindingId(String.valueOf(value.get("farmId")), String.valueOf(value.get("fieldId")));
        String boundId = firebaseConfig.isInitialized() ? readBinding(binding) : fieldBindings.get(binding);
        return deviceId.equals(boundId) ? Optional.of(value) : Optional.empty();
    }

    public Optional<Map<String, Object>> findForField(String farmId, String fieldId) {
        String binding = bindingId(farmId, fieldId);
        String id = firebaseConfig.isInitialized() ? readBoundDevice(binding) : fieldBindings.get(binding);
        return id == null ? Optional.empty() : Optional.ofNullable(read("iot_devices", id));
    }

    public void updateLastSeen(String deviceId, Instant at, boolean dht11Healthy, boolean soilSensorHealthy) {
        if (firebaseConfig.isInitialized()) {
            try { FirestoreClient.getFirestore().collection("iot_devices").document(deviceId)
                    .update(Map.of("lastSeenAt", at.toString(), "sensorHealth", Map.of("DHT11", dht11Healthy ? "HEALTHY" : "ERROR", "FC-28", soilSensorHealthy ? "HEALTHY" : "ERROR"))).get(); }
            catch (Exception e) { throw new DatabaseUnavailableException("Unable to update device last-seen time", e); }
        } else devices.computeIfPresent(deviceId, (id, doc) -> { Map<String, Object> copy = new java.util.HashMap<>(doc); copy.put("lastSeenAt", at.toString()); copy.put("sensorHealth", Map.of("DHT11", dht11Healthy ? "HEALTHY" : "ERROR", "FC-28", soilSensorHealthy ? "HEALTHY" : "ERROR")); return copy; });
    }

    private Map<String, Object> read(String collection, String id) {
        if (!firebaseConfig.isInitialized()) return devices.get(id) == null ? null : new java.util.HashMap<>(devices.get(id));
        try {
            DocumentSnapshot doc = FirestoreClient.getFirestore().collection(collection).document(id).get().get();
            if (!doc.exists()) return null;
            Map<String, Object> map = new java.util.HashMap<>(doc.getData()); map.put("id", doc.getId()); return map;
        } catch (Exception e) { throw new DatabaseUnavailableException("Unable to read IoT device", e); }
    }

    private String readBinding(String bindingId) {
        try {
            DocumentSnapshot doc = FirestoreClient.getFirestore().collection("iot_device_bindings").document(bindingId).get().get();
            return doc.exists() && Boolean.TRUE.equals(doc.getBoolean("active")) ? doc.getString("deviceId") : null;
        } catch (Exception e) { throw new DatabaseUnavailableException("Unable to read IoT device binding", e); }
    }

    private String readBoundDevice(String bindingId) {
        try {
            DocumentSnapshot doc = FirestoreClient.getFirestore().collection("iot_device_bindings").document(bindingId).get().get();
            return doc.exists() ? doc.getString("deviceId") : null;
        } catch (Exception e) { throw new DatabaseUnavailableException("Unable to read IoT device binding", e); }
    }

    private static Map<String, Object> deviceDocument(String farmId, String fieldId, String id, String hash) {
        return deviceDocument(farmId, fieldId, id, hash, "ACTIVE");
    }

    private static Map<String, Object> deviceDocument(String farmId, String fieldId, String id, String hash, String status) {
        return new java.util.HashMap<>(Map.of("deviceId", id, "farmId", farmId, "fieldId", fieldId,
                "secretHash", hash, "status", status, "registeredAt", Instant.now().toString()));
    }

    private static boolean isExpired(String registeredAt) {
        try { return registeredAt == null || Instant.parse(registeredAt).plus(PENDING_REGISTRATION_TTL).isBefore(Instant.now()); }
        catch (RuntimeException invalidTimestamp) { return true; }
    }

    private static Map<String, Object> withStatus(Map<String, Object> doc, String status) {
        Map<String, Object> copy = new java.util.HashMap<>(doc); copy.put("status", status); copy.put("revokedAt", Instant.now().toString()); return copy;
    }

    private static String bindingId(String farmId, String fieldId) {
        try {
            byte[] digest = java.security.MessageDigest.getInstance("SHA-256")
                    .digest((farmId + "|" + fieldId).getBytes(java.nio.charset.StandardCharsets.UTF_8));
            return "iot_binding_" + java.util.HexFormat.of().formatHex(digest);
        } catch (java.security.NoSuchAlgorithmException impossible) { throw new IllegalStateException(impossible); }
    }

    private static boolean hasMessage(Throwable error, String text) {
        for (Throwable t = error; t != null; t = t.getCause()) if (t.getMessage() != null && t.getMessage().contains(text)) return true;
        return false;
    }
}
