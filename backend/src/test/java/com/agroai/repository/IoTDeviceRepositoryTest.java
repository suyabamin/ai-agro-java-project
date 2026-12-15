package com.agroai.repository;

import com.agroai.config.FirebaseConfig;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class IoTDeviceRepositoryTest {
    @Test
    void enforcesOneActiveDevicePerFieldAndSupportsRotationAndRevocation() {
        FirebaseConfig config = mock(FirebaseConfig.class);
        when(config.isInitialized()).thenReturn(false);
        var repository = new IoTDeviceRepository(config);
        repository.register("farm-1", "field-1", "dev-1", "hash-1");
        assertThrows(IllegalStateException.class, () -> repository.register("farm-1", "field-1", "dev-2", "hash-2"));
        repository.replace("farm-1", "field-1", "dev-2", "hash-2");
        assertTrue(repository.findActive("dev-1").isEmpty());
        assertEquals("field-1", repository.findActive("dev-2").orElseThrow().get("fieldId"));
        repository.revoke("farm-1", "field-1");
        assertTrue(repository.findActive("dev-2").isEmpty());
        assertEquals("REVOKED", repository.findForField("farm-1", "field-1").orElseThrow().get("status"));
        repository.register("farm-1", "field-1", "dev-3", "hash-3");
        assertEquals("dev-3", repository.findActive("dev-3").orElseThrow().get("deviceId"));
    }

    @Test
    void devicesForDifferentFieldsRemainIsolated() {
        FirebaseConfig config = mock(FirebaseConfig.class);
        when(config.isInitialized()).thenReturn(false);
        var repository = new IoTDeviceRepository(config);
        repository.register("farm-1", "field-a", "dev-a", "hash-a");
        repository.register("farm-1", "field-b", "dev-b", "hash-b");
        assertEquals("field-a", repository.findForField("farm-1", "field-a").orElseThrow().get("fieldId"));
        assertEquals("field-b", repository.findForField("farm-1", "field-b").orElseThrow().get("fieldId"));
    }

    @Test
    void preparedDeviceCannotAuthenticateUntilFieldCreationIsActivatedAndCanBeCanceled() {
        FirebaseConfig config = mock(FirebaseConfig.class);
        when(config.isInitialized()).thenReturn(false);
        var repository = new IoTDeviceRepository(config);
        repository.prepareRegistration("farm-1", "field-pending", "dev-pending", "hash");

        assertTrue(repository.findActive("dev-pending").isEmpty());
        assertEquals("PENDING", repository.findForField("farm-1", "field-pending").orElseThrow().get("status"));
        assertThrows(IllegalStateException.class, () -> repository.prepareRegistration("farm-1", "field-pending", "dev-racer", "hash-2"));

        repository.cancelPending("farm-1", "field-pending", "dev-pending");
        assertEquals("FAILED", repository.findForField("farm-1", "field-pending").orElseThrow().get("status"));
        repository.prepareRegistration("farm-1", "field-pending", "dev-retry", "hash-3");
        repository.activate("farm-1", "field-pending", "dev-retry");
        assertEquals("dev-retry", repository.findActive("dev-retry").orElseThrow().get("deviceId"));
    }
}
