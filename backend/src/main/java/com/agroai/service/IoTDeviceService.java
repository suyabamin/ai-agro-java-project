package com.agroai.service;

import com.agroai.repository.IoTDeviceRepository;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Service;

import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

@Service
public class IoTDeviceService {
    private final IoTDeviceRepository repository;
    private final BCryptPasswordEncoder encoder = new BCryptPasswordEncoder(12);
    private final SecureRandom secureRandom = new SecureRandom();

    public IoTDeviceService(IoTDeviceRepository repository) { this.repository = repository; }

    public Provisioning register(String farmId, String fieldId) { return provision(farmId, fieldId, false); }
    public Provisioning replace(String farmId, String fieldId) { return provision(farmId, fieldId, true); }

    public Provisioning prepareRegistration(String farmId, String fieldId) {
        byte[] bytes = new byte[32]; secureRandom.nextBytes(bytes);
        String secret = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        String deviceId = "dev_" + UUID.randomUUID().toString().replace("-", "");
        repository.prepareRegistration(farmId, fieldId, deviceId, encoder.encode(secret));
        return new Provisioning(deviceId, secret, "Device " + deviceId + "." + secret, "/api/v1/iot/telemetry", 20);
    }

    public void activateRegistration(String farmId, String fieldId, String deviceId) {
        repository.activate(farmId, fieldId, deviceId);
    }

    public void cancelPendingRegistration(String farmId, String fieldId, String deviceId) {
        repository.cancelPending(farmId, fieldId, deviceId);
    }

    private Provisioning provision(String farmId, String fieldId, boolean replace) {
        byte[] bytes = new byte[32]; secureRandom.nextBytes(bytes);
        String secret = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        String deviceId = "dev_" + UUID.randomUUID().toString().replace("-", "");
        String hash = encoder.encode(secret);
        if (replace) repository.replace(farmId, fieldId, deviceId, hash);
        else repository.register(farmId, fieldId, deviceId, hash);
        return new Provisioning(deviceId, secret, "Device " + deviceId + "." + secret, "/api/v1/iot/telemetry", 20);
    }

    public DeviceIdentity authenticate(String authorization) {
        if (authorization == null || !authorization.startsWith("Device ")) throw new IllegalArgumentException("Device authorization is required");
        String raw = authorization.substring(7).trim();
        int split = raw.indexOf('.');
        if (split < 1 || split == raw.length() - 1) throw new IllegalArgumentException("Invalid device authorization");
        String id = raw.substring(0, split);
        String secret = raw.substring(split + 1);
        Map<String, Object> device = repository.findActive(id).orElseThrow(() -> new IllegalArgumentException("Device is not registered or has been revoked"));
        Object hash = device.get("secretHash");
        if (!(hash instanceof String hashText) || !encoder.matches(secret, hashText)) throw new IllegalArgumentException("Invalid device authorization");
        return new DeviceIdentity(id, String.valueOf(device.get("farmId")), String.valueOf(device.get("fieldId")));
    }

    public Map<String, Object> status(String farmId, String fieldId) {
        Map<String, Object> result = new LinkedHashMap<>();
        var optional = repository.findForField(farmId, fieldId);
        if (optional.isEmpty()) {
            result.put("deviceId", null); result.put("registrationStatus", "NOT_REGISTERED");
            result.put("connectionStatus", "DISCONNECTED"); result.put("lastSeenAt", null);
            result.put("sensorHealth", Map.of("DHT11", "UNKNOWN", "FC-28", "UNKNOWN"));
        } else if ("PENDING".equals(optional.get().get("status")) || "FAILED".equals(optional.get().get("status"))
                || "ABANDONED".equals(optional.get().get("status"))) {
            result.put("deviceId", optional.get().get("deviceId")); result.put("registrationStatus", "RECOVERY_REQUIRED");
            result.put("connectionStatus", "DISCONNECTED"); result.put("lastSeenAt", optional.get().get("lastSeenAt"));
            result.put("sensorHealth", optional.get().getOrDefault("sensorHealth", Map.of("DHT11", "UNKNOWN", "FC-28", "UNKNOWN")));
        } else if (!"ACTIVE".equals(optional.get().get("status"))) {
            result.put("deviceId", optional.get().get("deviceId")); result.put("registrationStatus", "REVOKED");
            result.put("connectionStatus", "DISCONNECTED"); result.put("lastSeenAt", optional.get().get("lastSeenAt"));
            result.put("sensorHealth", optional.get().getOrDefault("sensorHealth", Map.of("DHT11", "UNKNOWN", "FC-28", "UNKNOWN")));
        } else {
            Map<String, Object> device = optional.get();
            String lastSeen = (String) device.get("lastSeenAt");
            String connection = "REGISTERED";
            if (lastSeen != null) {
                Duration age = Duration.between(Instant.parse(lastSeen), Instant.now());
                connection = age.compareTo(Duration.ofSeconds(90)) <= 0 ? "CONNECTED"
                        : age.compareTo(Duration.ofMinutes(5)) <= 0 ? "STALE" : "DISCONNECTED";
            }
            result.put("deviceId", device.get("deviceId")); result.put("registrationStatus", "REGISTERED");
            result.put("connectionStatus", connection); result.put("lastSeenAt", lastSeen);
            result.put("sensorHealth", device.getOrDefault("sensorHealth", Map.of("DHT11", "UNKNOWN", "FC-28", "UNKNOWN")));
        }
        result.put("samplingIntervalSeconds", 20);
        result.put("components", java.util.List.of(
                Map.of("name", "DHT11", "pin", "GPIO 4", "status", "UNKNOWN"),
                Map.of("name", "FC-28 AO", "pin", "GPIO 34", "status", "UNKNOWN")));
        return result;
    }

    public void revoke(String farmId, String fieldId) { repository.revoke(farmId, fieldId); }
    public void markSeen(String deviceId, Instant at, boolean dht11Healthy, boolean soilSensorHealthy) {
        repository.updateLastSeen(deviceId, at, dht11Healthy, soilSensorHealthy);
    }

    public record Provisioning(String deviceId, String deviceSecret, String authorizationHeader,
                               String endpoint, int samplingIntervalSeconds) { }
    public record DeviceIdentity(String deviceId, String farmId, String fieldId) { }
}
