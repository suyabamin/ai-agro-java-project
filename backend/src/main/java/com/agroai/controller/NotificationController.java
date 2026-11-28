package com.agroai.controller;

import com.agroai.dto.ApiResponse;
import com.agroai.dto.CursorPageResponse;
import com.agroai.dto.NotificationResponseDTO;
import com.agroai.dto.UnreadCountDTO;
import com.agroai.security.FirebaseUserDetails;
import com.agroai.service.NotificationService;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

@RestController
@Validated
@RequestMapping("/api/v1/users/me/notifications")
public class NotificationController {

    private final NotificationService notificationService;

    public NotificationController(NotificationService notificationService) {
        this.notificationService = notificationService;
    }

    @GetMapping
    public ResponseEntity<ApiResponse<CursorPageResponse<NotificationResponseDTO>>> listNotifications(
            @RequestParam(required = false) String cursor,
            @RequestParam(defaultValue = "20") @Min(1) @Max(50) Integer size,
            @AuthenticationPrincipal FirebaseUserDetails userDetails) {
        CursorPageResponse<NotificationResponseDTO> page = notificationService.getNotifications(
                userDetails.getUid(), cursor, size);
        return ResponseEntity.ok(ApiResponse.success(page, "Notifications retrieved successfully"));
    }

    @GetMapping("/unread-count")
    public ResponseEntity<ApiResponse<UnreadCountDTO>> getUnreadCount(
            @AuthenticationPrincipal FirebaseUserDetails userDetails) {
        UnreadCountDTO count = notificationService.getUnreadCount(userDetails.getUid());
        return ResponseEntity.ok(ApiResponse.success(count, "Unread notification count retrieved successfully"));
    }

    @PatchMapping("/{notificationId}/read")
    public ResponseEntity<ApiResponse<Map<String, Object>>> markAsRead(
            @PathVariable @NotBlank String notificationId,
            @AuthenticationPrincipal FirebaseUserDetails userDetails) {
        notificationService.markAsRead(userDetails.getUid(), notificationId);
        return ResponseEntity.ok(ApiResponse.success(Map.of("id", notificationId, "isRead", true), "Notification marked as read"));
    }

    @PostMapping("/read-all")
    public ResponseEntity<ApiResponse<Map<String, Object>>> markAllAsRead(
            @AuthenticationPrincipal FirebaseUserDetails userDetails) {
        int updated = notificationService.markAllAsRead(userDetails.getUid());
        return ResponseEntity.ok(ApiResponse.success(Map.of("updatedCount", updated), "All notifications marked as read"));
    }
}
