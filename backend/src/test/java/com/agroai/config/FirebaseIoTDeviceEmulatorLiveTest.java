package com.agroai.config;

import com.agroai.repository.IoTDeviceRepository;
import com.google.auth.oauth2.AccessToken;
import com.google.auth.oauth2.GoogleCredentials;
import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.Date;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** Local Firestore Emulator integration coverage for the recoverable IoT device lifecycle. */
class FirebaseIoTDeviceEmulatorLiveTest {
    private static FirebaseApp firebaseApp;

    @BeforeAll
    static void initializeEmulatorApp() {
        String emulatorHost = System.getenv("FIRESTORE_EMULATOR_HOST");
        if (!"127.0.0.1:8085".equals(emulatorHost)) {
            throw new IllegalStateException("Refusing to run unless FIRESTORE_EMULATOR_HOST is exactly 127.0.0.1:8085");
        }
        GoogleCredentials credentials = GoogleCredentials.create(new AccessToken("emulator-test-token",
                Date.from(Instant.now().plusSeconds(3600))));
        firebaseApp = FirebaseApp.initializeApp(FirebaseOptions.builder()
                .setCredentials(credentials).setProjectId("demo-agroai-iot-device").build());
    }

    @AfterAll
    static void closeEmulatorApp() {
        if (firebaseApp != null) firebaseApp.delete();
    }

    @Test
    void reservationActivationCancellationAndRotationAreTransactionalInFirestore() {
        String suffix = UUID.randomUUID().toString().replace("-", "");
        String farmId = "farm-iot-" + suffix;
        String fieldId = farmId + "--plot-1";
        FirebaseConfig config = mock(FirebaseConfig.class);
        when(config.isInitialized()).thenReturn(true);
        IoTDeviceRepository repository = new IoTDeviceRepository(config);

        repository.prepareRegistration(farmId, fieldId, "dev-pending-" + suffix, "hash-pending");
        assertEquals("PENDING", repository.findForField(farmId, fieldId).orElseThrow().get("status"));
        assertTrue(repository.findActive("dev-pending-" + suffix).isEmpty(), "Pending credential must not authenticate");
        assertThrows(IllegalStateException.class,
                () -> repository.prepareRegistration(farmId, fieldId, "dev-racer-" + suffix, "hash-racer"));

        repository.activate(farmId, fieldId, "dev-pending-" + suffix);
        assertEquals("dev-pending-" + suffix, repository.findActive("dev-pending-" + suffix).orElseThrow().get("deviceId"));

        repository.replace(farmId, fieldId, "dev-replacement-" + suffix, "hash-replacement");
        assertTrue(repository.findActive("dev-pending-" + suffix).isEmpty());
        assertEquals("dev-replacement-" + suffix, repository.findActive("dev-replacement-" + suffix).orElseThrow().get("deviceId"));

        repository.revoke(farmId, fieldId);
        assertTrue(repository.findActive("dev-replacement-" + suffix).isEmpty());
        assertEquals("REVOKED", repository.findForField(farmId, fieldId).orElseThrow().get("status"));

        String failedField = farmId + "--plot-2";
        repository.prepareRegistration(farmId, failedField, "dev-failed-" + suffix, "hash-failed");
        repository.cancelPending(farmId, failedField, "dev-failed-" + suffix);
        assertEquals("FAILED", repository.findForField(farmId, failedField).orElseThrow().get("status"));
        repository.register(farmId, failedField, "dev-retry-" + suffix, "hash-retry");
        assertEquals("dev-retry-" + suffix, repository.findActive("dev-retry-" + suffix).orElseThrow().get("deviceId"));
    }
}
