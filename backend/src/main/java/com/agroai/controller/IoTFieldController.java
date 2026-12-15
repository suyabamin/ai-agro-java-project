package com.agroai.controller;

import com.agroai.dto.ApiResponse;
import com.agroai.dto.CreateFieldRequest;
import com.agroai.dto.FieldResponseDTO;
import com.agroai.exception.FieldNotFoundException;
import com.agroai.model.FieldSource;
import com.agroai.security.FirebaseUserDetails;
import com.agroai.security.RequiresRevocationCheck;
import com.agroai.service.FieldService;
import com.agroai.service.IoTDeviceService;
import com.agroai.util.KeyEncoder;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@RequestMapping("/api/v1/farms/{farmId}/fields")
public class IoTFieldController {
    private final FieldService fields;
    private final IoTDeviceService devices;

    public IoTFieldController(FieldService fields, IoTDeviceService devices) {
        this.fields = fields; this.devices = devices;
    }

    @RequiresRevocationCheck
    @PreAuthorize("@farmSecurity.isFarmManager(authentication, #farmId)")
    @PostMapping("/automatic-iot")
    public ResponseEntity<ApiResponse<Map<String, Object>>> create(@PathVariable String farmId,
            @Valid @RequestBody CreateFieldRequest request, @AuthenticationPrincipal FirebaseUserDetails user) {
        String canonicalFieldId = KeyEncoder.fieldDocId(farmId, request.localFieldId());
        IoTDeviceService.Provisioning provisioning = devices.prepareRegistration(farmId, canonicalFieldId);
        FieldResponseDTO field;
        try {
            field = fields.createIoTField(farmId, request, user);
            devices.activateRegistration(farmId, canonicalFieldId, provisioning.deviceId());
        } catch (RuntimeException failure) {
            try { devices.cancelPendingRegistration(farmId, canonicalFieldId, provisioning.deviceId()); }
            catch (RuntimeException cleanupFailure) { failure.addSuppressed(cleanupFailure); }
            throw failure;
        }
        return ResponseEntity.status(HttpStatus.CREATED).body(ApiResponse.success(Map.of(
                "field", field,
                "provisioning", Map.of("deviceId", provisioning.deviceId(), "deviceSecret", provisioning.deviceSecret(),
                        "authorizationHeader", provisioning.authorizationHeader(), "endpoint", provisioning.endpoint(),
                        "samplingIntervalSeconds", provisioning.samplingIntervalSeconds(), "retrieval", "ONE_TIME")),
                "Automatic IoT field created. Save the one-time device secret now."));
    }

    @GetMapping("/{fieldId}/iot-device")
    @PreAuthorize("@farmSecurity.isFarmMember(authentication, #farmId)")
    public ResponseEntity<ApiResponse<Map<String, Object>>> status(@PathVariable String farmId, @PathVariable String fieldId,
            @AuthenticationPrincipal FirebaseUserDetails user) {
        requireIoTField(farmId, fieldId, user);
        return ResponseEntity.ok(ApiResponse.success(devices.status(farmId, fieldId), "IoT device status retrieved"));
    }

    @RequiresRevocationCheck
    @PreAuthorize("@farmSecurity.isFarmOwner(authentication, #farmId)")
    @PostMapping("/{fieldId}/iot-device/replace")
    public ResponseEntity<ApiResponse<IoTDeviceService.Provisioning>> replace(@PathVariable String farmId,
            @PathVariable String fieldId, @AuthenticationPrincipal FirebaseUserDetails user) {
        requireIoTField(farmId, fieldId, user);
        return ResponseEntity.ok(ApiResponse.success(devices.replace(farmId, fieldId), "Replacement device provisioned; save its one-time secret now"));
    }

    @RequiresRevocationCheck
    @PreAuthorize("@farmSecurity.isFarmOwner(authentication, #farmId)")
    @DeleteMapping("/{fieldId}/iot-device")
    public ResponseEntity<ApiResponse<Void>> revoke(@PathVariable String farmId, @PathVariable String fieldId,
            @AuthenticationPrincipal FirebaseUserDetails user) {
        requireIoTField(farmId, fieldId, user);
        devices.revoke(farmId, fieldId);
        return ResponseEntity.ok(ApiResponse.success(null, "IoT device revoked"));
    }

    private void requireIoTField(String farmId, String fieldId, FirebaseUserDetails user) {
        FieldResponseDTO field = fields.getFieldById(farmId, fieldId, user);
        if (field == null || field.source() != FieldSource.AUTOMATIC_IOT) throw new FieldNotFoundException(fieldId);
    }
}
