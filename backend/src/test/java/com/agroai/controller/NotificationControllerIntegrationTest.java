package com.agroai.controller;

import com.agroai.model.Notification;
import com.agroai.security.FirebaseTokenVerifier;
import com.agroai.security.FirebaseUserDetails;
import com.agroai.service.NotificationService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.test.web.servlet.MockMvc;

import java.util.Map;

import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@DisplayName("NotificationController Integration & Security Tests")
class NotificationControllerIntegrationTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private NotificationService notificationService;

    @MockBean
    private FirebaseTokenVerifier tokenVerifier;

    private static final String OWNER_TOKEN = "valid.owner.token";
    private static final String FARMER_TOKEN = "valid.farmer.token";
    private static final String OWNER_UID = "notif-owner-uid-1";
    private static final String FARMER_UID = "notif-farmer-uid-1";

    @BeforeEach
    void setUp() {
        FirebaseUserDetails owner = new FirebaseUserDetails(OWNER_UID, "owner@agroai.org", "Owner", true, Map.of());
        FirebaseUserDetails farmer = new FirebaseUserDetails(FARMER_UID, "farmer@agroai.org", "Farmer", true, Map.of());

        when(tokenVerifier.verifyToken(eq(OWNER_TOKEN))).thenReturn(owner);
        when(tokenVerifier.verifyToken(eq(OWNER_TOKEN), eq(false))).thenReturn(owner);
        when(tokenVerifier.verifyToken(eq(OWNER_TOKEN), eq(true))).thenReturn(owner);

        when(tokenVerifier.verifyToken(eq(FARMER_TOKEN))).thenReturn(farmer);
        when(tokenVerifier.verifyToken(eq(FARMER_TOKEN), eq(false))).thenReturn(farmer);
        when(tokenVerifier.verifyToken(eq(FARMER_TOKEN), eq(true))).thenReturn(farmer);
    }

    @Test
    @DisplayName("Unauthenticated requests to notifications fail with 401")
    void requiresAuthentication() throws Exception {
        mockMvc.perform(get("/api/v1/users/me/notifications"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("Recipient can list, count, mark-read, and mark-all-read; non-recipient cannot mutate")
    void lifecycleAndIsolation() throws Exception {
        Notification ownerNotif = notificationService.createNotification(
                OWNER_UID,
                "JOB_APPLICATION_RECEIVED",
                "New job application",
                "Candidate applied.",
                "job_application",
                "app-100",
                "farm-100"
        );

        mockMvc.perform(get("/api/v1/users/me/notifications")
                        .header("Authorization", "Bearer " + OWNER_TOKEN))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.items[0].id").value(ownerNotif.getId()));

        mockMvc.perform(get("/api/v1/users/me/notifications/unread-count")
                        .header("Authorization", "Bearer " + OWNER_TOKEN))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.unreadCount").isNumber());

        // Farmer cannot see or mark owner's notification as read
        mockMvc.perform(patch("/api/v1/users/me/notifications/" + ownerNotif.getId() + "/read")
                        .header("Authorization", "Bearer " + FARMER_TOKEN))
                .andExpect(status().isBadRequest());

        // Owner marks notification as read
        mockMvc.perform(patch("/api/v1/users/me/notifications/" + ownerNotif.getId() + "/read")
                        .header("Authorization", "Bearer " + OWNER_TOKEN))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.isRead").value(true));

        mockMvc.perform(post("/api/v1/users/me/notifications/read-all")
                        .header("Authorization", "Bearer " + OWNER_TOKEN))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true));
    }

    @Test
    @DisplayName("Out-of-bounds page size is rejected with 400")
    void rejectsInvalidPageSize() throws Exception {
        mockMvc.perform(get("/api/v1/users/me/notifications?size=0")
                        .header("Authorization", "Bearer " + OWNER_TOKEN))
                .andExpect(status().isBadRequest());

        mockMvc.perform(get("/api/v1/users/me/notifications?size=51")
                        .header("Authorization", "Bearer " + OWNER_TOKEN))
                .andExpect(status().isBadRequest());
    }
}
