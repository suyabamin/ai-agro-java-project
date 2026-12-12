package com.agroai.dto;

import com.agroai.model.AssignmentStatus;
import com.agroai.model.Field;
import com.agroai.model.FieldAssignment;

import java.time.Instant;
import java.util.List;

public record FieldAssignmentResponseDTO(
        String assignmentId,
        String farmId,
        String fieldId,
        String farmerUid,
        String farmerSafeUid,
        String farmerName,
        AssignmentStatus status,
        List<String> permissions,
        String assignedByUid,
        String sourceApplicationId,
        String sourceJobId,
        Instant assignedAt,
        Instant updatedAt,
        Instant releasedAt,
        String releasedByUid,
        String releaseReason,
        Integer version,
        String fieldName,
        String cropType
) {
    public FieldAssignmentResponseDTO(
            String assignmentId,
            String farmId,
            String fieldId,
            String farmerUid,
            String farmerSafeUid,
            String farmerName,
            AssignmentStatus status,
            List<String> permissions,
            String assignedByUid,
            String sourceApplicationId,
            String sourceJobId,
            Instant assignedAt,
            Instant updatedAt,
            Instant releasedAt,
            String releasedByUid,
            String releaseReason,
            Integer version
    ) {
        this(assignmentId, farmId, fieldId, farmerUid, farmerSafeUid, farmerName, status, permissions,
                assignedByUid, sourceApplicationId, sourceJobId, assignedAt, updatedAt, releasedAt,
                releasedByUid, releaseReason, version, null, null);
    }

    public static FieldAssignmentResponseDTO fromEntity(FieldAssignment a) {
        return fromEntity(a, null);
    }

    public static FieldAssignmentResponseDTO fromEntity(FieldAssignment a, Field field) {
        if (a == null) {
            return null;
        }
        String resolvedFieldName = field != null ? field.getName() : null;
        String resolvedCropType = field != null && field.getCropType() != null ? field.getCropType().name() : null;
        return new FieldAssignmentResponseDTO(
                a.getAssignmentId(),
                a.getFarmId(),
                a.getFieldId(),
                a.getFarmerUid(),
                a.getFarmerSafeUid(),
                a.getFarmerName(),
                a.getStatus(),
                a.getPermissions(),
                a.getAssignedByUid(),
                a.getSourceApplicationId(),
                a.getSourceJobId(),
                a.getAssignedAt(),
                a.getUpdatedAt(),
                a.getReleasedAt(),
                a.getReleasedByUid(),
                a.getReleaseReason(),
                a.getVersion(),
                resolvedFieldName,
                resolvedCropType
        );
    }
}
