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
    private final FirebaseConfig firebaseConfig;
    private final Map<String, Map<String, Object>> devices = new ConcurrentHashMap<>();
    private final Map<String, String> fieldBindings = new ConcurrentHashMap<>();

    public IoTDeviceRepository(FirebaseConfig firebaseConfig) { this.firebaseConfig = firebaseConfig; }

    public void register(String farmId, String fieldId, String deviceId, String secretHash) {
        String bindingId = bindingId(farmId, fieldId);
        if (firebaseConfig.isInitialized()) {
            try {
                Firestore db = FirestoreClient.getFirestore();
                db.runTransaction(tx -> {
                    DocumentReference binding = db.collection("iot_device_bindings").document(bindingId);
                    DocumentReference device = db.collection("iot_devices").document(deviceId);
                    DocumentSnapshot prior = tx.get(binding).get();
                    if (prior.exists() && Boolean.TRUE.equals(prior.getBoolean("active"))) {
                        throw new IllegalStateException("This IoT field already has an active device");
                    }
                    tx.create(device, deviceDocument(farmId, fieldId, deviceId, secretHash));
                    tx.set(binding, Map.of("farmId", farmId, "fieldId", fieldId, "deviceId", deviceId, "active", true));
                    return null;
                }).get();
            } catch (Exception e) {
                if (hasMessage(e, "already has an active device")) throw new IllegalStateException("This IoT field already has an active device");
                throw new DatabaseUnavailableException("Unable to register IoT device", e);
            }
            return;
        }
        synchronized (fieldBindings) {
            String priorId = fieldBindings.get(bindingId);
            Map<String, Object> prior = priorId == null ? null : devices.get(priorId);
            if (prior != null && "ACTIVE".equals(prior.get("status"))) throw new IllegalStateException("This IoT field already has an active device");
            devices.put(deviceId, deviceDocument(farmId, fieldId, deviceId, secretHash));
            fieldBindings.put(bindingId, deviceId);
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
        return new java.util.HashMap<>(Map.of("deviceId", id, "farmId", farmId, "fieldId", fieldId,
                "secretHash", hash, "status", "ACTIVE", "registeredAt", Instant.now().toString()));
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
