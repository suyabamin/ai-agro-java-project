package com.agroai.controller;

import com.agroai.dto.InitializeProfileRequest;
import com.agroai.dto.UpdateProfileRequest;
import com.agroai.model.AccountStatus;
import com.agroai.repository.UserRepository;
import com.agroai.security.FirebaseTokenVerifier;
import com.agroai.security.FirebaseUserDetails;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import java.util.Map;

import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@DisplayName("UserController & Profile Lifecycle Tests")
class UserControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private UserRepository userRepository;

    @MockBean
    private FirebaseTokenVerifier tokenVerifier;

    private static final String TEST_TOKEN = "valid.test.jwt.token";
    private static final String TEST_UID = "test-uid-8821";
    private static final String TEST_EMAIL = "farmer.karim@agroai.org";

    @BeforeEach
    void setUp() {
        userRepository.clearAllForTesting();

        FirebaseUserDetails userDetails = new FirebaseUserDetails(
                TEST_UID,
                TEST_EMAIL,
                "Karim Farmer",
                true,
                Map.of()
        );
        when(tokenVerifier.verifyToken(eq(TEST_TOKEN))).thenReturn(userDetails);
        when(tokenVerifier.verifyToken(eq(TEST_TOKEN), eq(false))).thenReturn(userDetails);
        when(tokenVerifier.verifyToken(eq(TEST_TOKEN), eq(true))).thenReturn(userDetails);
    }

    @Test
    @DisplayName("[M2-REG-03] GET /api/v1/users/me returns 404 when profile is not initialized")
    void testGetUninitializedProfileReturns404() throws Exception {
        mockMvc.perform(get("/api/v1/users/me")
                        .header("Authorization", "Bearer " + TEST_TOKEN)
                        .accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.success").value(false));
    }

    @Test
    @DisplayName("[M2-REG-01] POST /api/v1/users/me/initialize initializes fresh profile with version 1")
    void testInitializeFreshProfile() throws Exception {
        InitializeProfileRequest request = new InitializeProfileRequest(
                "Karim Hossain",
                "+8801712345678",
                "Organic rice farmer with 10 years experience",
                "en"
        );

        mockMvc.perform(post("/api/v1/users/me/initialize")
                        .header("Authorization", "Bearer " + TEST_TOKEN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.uid").value(TEST_UID))
                .andExpect(jsonPath("$.data.email").value(TEST_EMAIL))
                .andExpect(jsonPath("$.data.fullName").value("Karim Hossain"))
                .andExpect(jsonPath("$.data.profileVersion").value(1))
                .andExpect(jsonPath("$.data.accountStatus").value("ACTIVE"));
    }

    @Test
    @DisplayName("[M2-REG-02] POST /api/v1/users/me/initialize is idempotent on repeated invocation")
    void testIdempotentRepeatedInitialization() throws Exception {
        InitializeProfileRequest request = new InitializeProfileRequest("Karim Hossain", "+8801712345678", "Bio", "en");

        // First initialization
        userRepository.initializeProfile(TEST_UID, TEST_EMAIL, request);

        // Second initialization attempt
        mockMvc.perform(post("/api/v1/users/me/initialize")
                        .header("Authorization", "Bearer " + TEST_TOKEN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(request)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.uid").value(TEST_UID))
                .andExpect(jsonPath("$.data.profileVersion").value(1));
    }

    @Test
    @DisplayName("[M2-CON-01] PUT /api/v1/users/me updates profile and increments profileVersion to 2")
    void testUpdateProfileIncrementsVersion() throws Exception {
        InitializeProfileRequest initReq = new InitializeProfileRequest("Karim Hossain", "+8801712345678", "Bio", "en");
        userRepository.initializeProfile(TEST_UID, TEST_EMAIL, initReq);

        UpdateProfileRequest updateReq = new UpdateProfileRequest(
                "Karim H. Updated",
                "+8801799999999",
                "Updated agricultural bio",
                "https://storage.agroai.org/avatars/karim.png",
                "bn",
                1 // expectedVersion matching current version
        );

        mockMvc.perform(put("/api/v1/users/me")
                        .header("Authorization", "Bearer " + TEST_TOKEN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(updateReq)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.fullName").value("Karim H. Updated"))
                .andExpect(jsonPath("$.data.preferredLanguage").value("bn"))
                .andExpect(jsonPath("$.data.profileVersion").value(2));
    }

    @Test
    @DisplayName("[M2-CON-02] PUT /api/v1/users/me rejects stale expectedVersion with 409 Conflict")
    void testStaleExpectedVersionRejection() throws Exception {
        InitializeProfileRequest initReq = new InitializeProfileRequest("Karim Hossain", "+8801712345678", "Bio", "en");
        userRepository.initializeProfile(TEST_UID, TEST_EMAIL, initReq);

        // Submit with stale version 99 (current is 1)
        UpdateProfileRequest updateReq = new UpdateProfileRequest(
                "Karim Stale",
                "+8801799999999",
                "Bio",
                null,
                "en",
                99
        );

        mockMvc.perform(put("/api/v1/users/me")
                        .header("Authorization", "Bearer " + TEST_TOKEN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(updateReq)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.success").value(false));
    }

    @Test
    @DisplayName("[M2-REC-01] POST /api/v1/users/me/reconcile synchronizes public projection")
    void testReconcileProfile() throws Exception {
        InitializeProfileRequest initReq = new InitializeProfileRequest("Karim Hossain", "+8801712345678", "Bio", "en");
        userRepository.initializeProfile(TEST_UID, TEST_EMAIL, initReq);

        mockMvc.perform(post("/api/v1/users/me/reconcile")
                        .header("Authorization", "Bearer " + TEST_TOKEN)
                        .accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.uid").value(TEST_UID));
    }

    @Test
    @DisplayName("[M2-PRV-01] GET /api/v1/users/{uid}/public returns sanitized public profile without phone or email")
    void testGetPublicProfileSanitized() throws Exception {
        InitializeProfileRequest initReq = new InitializeProfileRequest("Karim Hossain", "+8801712345678", "Bio", "en");
        userRepository.initializeProfile(TEST_UID, TEST_EMAIL, initReq);

        mockMvc.perform(get("/api/v1/users/" + TEST_UID + "/public")
                        .header("Authorization", "Bearer " + TEST_TOKEN)
                        .accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.success").value(true))
                .andExpect(jsonPath("$.data.uid").value(TEST_UID))
                .andExpect(jsonPath("$.data.fullName").value("Karim Hossain"))
                .andExpect(jsonPath("$.data.phoneNumber").doesNotExist())
                .andExpect(jsonPath("$.data.email").doesNotExist());
    }

    @Test
    @DisplayName("[M2-SUS-01] Suspended user account is blocked with 403 Forbidden on protected requests")
    void testSuspendedUserAccessBlocked() throws Exception {
        InitializeProfileRequest initReq = new InitializeProfileRequest("Karim Hossain", "+8801712345678", "Bio", "en");
        userRepository.initializeProfile(TEST_UID, TEST_EMAIL, initReq);
        userRepository.updateAccountStatus(TEST_UID, AccountStatus.SUSPENDED);

        mockMvc.perform(get("/api/v1/users/me")
                        .header("Authorization", "Bearer " + TEST_TOKEN)
                        .accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.success").value(false));
    }

    @Test
    @DisplayName("[M7-SEC-01] Submitting rolePreference=OWNER never grants FARM_OWNER or FARM_MANAGER")
    void testRolePreferenceOwnerCannotEscalatePrivileges() throws Exception {
        InitializeProfileRequest initReq = new InitializeProfileRequest("Untrusted User", "+8801712345678", "Bio", "en");
        initReq.setRolePreference("OWNER");

        mockMvc.perform(post("/api/v1/users/me/initialize")
                        .header("Authorization", "Bearer " + TEST_TOKEN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(initReq)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.activeRoles[0]").value("GENERAL_USER"))
                .andExpect(jsonPath("$.data.activeRoles.length()").value(1));

        mockMvc.perform(get("/api/v1/users/me")
                        .header("Authorization", "Bearer " + TEST_TOKEN))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.activeRoles[0]").value("GENERAL_USER"))
                .andExpect(jsonPath("$.data.activeRoles.length()").value(1));
    }

    @Test
    @DisplayName("[M7-SEC-02] Submitting rolePreference=FARMER grants FARMER and GENERAL_USER only")
    void testRolePreferenceFarmerAssignsFarmerRoleOnly() throws Exception {
        InitializeProfileRequest initReq = new InitializeProfileRequest("Farmer User", "+8801712345678", "Bio", "en");
        initReq.setRolePreference("FARMER");

        mockMvc.perform(post("/api/v1/users/me/initialize")
                        .header("Authorization", "Bearer " + TEST_TOKEN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(initReq)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.activeRoles[0]").value("FARMER"))
                .andExpect(jsonPath("$.data.activeRoles[1]").value("GENERAL_USER"))
                .andExpect(jsonPath("$.data.activeRoles.length()").value(2));
    }

    @Test
    @DisplayName("[M7-SEC-03] Invalid rolePreference value is rejected with 400 Bad Request")
    void testInvalidRolePreferenceRejected() throws Exception {
        InitializeProfileRequest initReq = new InitializeProfileRequest("Bad Role", "+8801712345678", "Bio", "en");
        initReq.setRolePreference("ADMIN");

        mockMvc.perform(post("/api/v1/users/me/initialize")
                        .header("Authorization", "Bearer " + TEST_TOKEN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(initReq)))
                .andExpect(status().isBadRequest());
    }

    @Test
    @DisplayName("[M16-REG-04] Submitting rolePreference=FIELD_FARMER assigns FARMER and GENERAL_USER and survives profile updates")
    void testRolePreferenceFieldFarmerPersistsAcrossReadsAndUpdates() throws Exception {
        InitializeProfileRequest initReq = new InitializeProfileRequest("Field Farmer", "+8801712345678", "Bio", "en");
        initReq.setRolePreference("FIELD_FARMER");

        mockMvc.perform(post("/api/v1/users/me/initialize")
                        .header("Authorization", "Bearer " + TEST_TOKEN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(initReq)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.activeRoles[0]").value("FARMER"))
                .andExpect(jsonPath("$.data.activeRoles[1]").value("GENERAL_USER"))
                .andExpect(jsonPath("$.data.contextualPermissions.primaryRole").value("FARMER"));

        UpdateProfileRequest updateReq = new UpdateProfileRequest("Field Farmer Updated", null, null, null, "bn", 1);
        mockMvc.perform(put("/api/v1/users/me")
                        .header("Authorization", "Bearer " + TEST_TOKEN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(updateReq)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.activeRoles[0]").value("FARMER"))
                .andExpect(jsonPath("$.data.contextualPermissions.primaryRole").value("FARMER"));
    }

    @Test
    @DisplayName("[M16-REG-05] Submitting rolePreference=SPECIALIST preserves SPECIALIST role without granting Owner")
    void testRolePreferenceSpecialistPreservesSpecialistWithoutOwner() throws Exception {
        InitializeProfileRequest initReq = new InitializeProfileRequest("Crop Specialist", "+8801712345678", "Agronomy", "en");
        initReq.setRolePreference("SPECIALIST");

        mockMvc.perform(post("/api/v1/users/me/initialize")
                        .header("Authorization", "Bearer " + TEST_TOKEN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(initReq)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.activeRoles[0]").value("SPECIALIST"))
                .andExpect(jsonPath("$.data.activeRoles[1]").value("FARMER"))
                .andExpect(jsonPath("$.data.activeRoles[2]").value("GENERAL_USER"))
                .andExpect(jsonPath("$.data.contextualPermissions.primaryRole").value("SPECIALIST"));

        mockMvc.perform(get("/api/v1/users/me")
                        .header("Authorization", "Bearer " + TEST_TOKEN))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.activeRoles[0]").value("SPECIALIST"))
                .andExpect(jsonPath("$.data.contextualPermissions.primaryRole").value("SPECIALIST"));
    }

    @Test
    @DisplayName("[M16-REG-06] Re-initializing existing FARMER account with rolePreference=OWNER never overwrites Farmer role")
    void testFarmerCannotEscalateToOwnerViaReInitialize() throws Exception {
        InitializeProfileRequest farmerReq = new InitializeProfileRequest("Karim Farmer", "+8801712345678", "Bio", "en");
        farmerReq.setRolePreference("FARMER");

        mockMvc.perform(post("/api/v1/users/me/initialize")
                        .header("Authorization", "Bearer " + TEST_TOKEN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(farmerReq)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.activeRoles[0]").value("FARMER"));

        InitializeProfileRequest tamperReq = new InitializeProfileRequest("Karim Farmer", "+8801712345678", "Bio", "en");
        tamperReq.setRolePreference("OWNER");

        mockMvc.perform(post("/api/v1/users/me/initialize")
                        .header("Authorization", "Bearer " + TEST_TOKEN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(tamperReq)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.activeRoles[0]").value("FARMER"))
                .andExpect(jsonPath("$.data.contextualPermissions.primaryRole").value("FARMER"));
    }

    @Test
    @DisplayName("[M16-REG-07] Missing rolePreference never defaults to FARM_OWNER or FARM_MANAGER")
    void testMissingRolePreferenceNeverDefaultsToOwner() throws Exception {
        InitializeProfileRequest initReq = new InitializeProfileRequest("Neutral User", "+8801712345678", "Bio", "en");

        mockMvc.perform(post("/api/v1/users/me/initialize")
                        .header("Authorization", "Bearer " + TEST_TOKEN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(initReq)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.activeRoles[0]").value("GENERAL_USER"))
                .andExpect(jsonPath("$.data.activeRoles.length()").value(1));
    }

    @Test
    @DisplayName("[M16-REG-08] Farmer cannot access another owner farm endpoint (403 Forbidden)")
    void testFarmerDeniedOwnerFarmAccess() throws Exception {
        InitializeProfileRequest initReq = new InitializeProfileRequest("Karim Farmer", "+8801712345678", "Bio", "en");
        initReq.setRolePreference("FARMER");
        userRepository.initializeProfile(TEST_UID, TEST_EMAIL, initReq);

        mockMvc.perform(get("/api/v1/farms/farm-other-owner-999")
                        .header("Authorization", "Bearer " + TEST_TOKEN))
                .andExpect(status().isForbidden());
    }
}
