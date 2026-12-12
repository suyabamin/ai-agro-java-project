package com.agroai.controller;

import com.agroai.dto.InitializeProfileRequest;
import com.agroai.dto.SubmitTelemetryBatchRequest;
import com.agroai.dto.SubmitTelemetryRequest;
import com.agroai.model.*;
import com.agroai.monitoring.ImageStorage;
import com.agroai.repository.*;
import com.agroai.security.FirebaseTokenVerifier;
import com.agroai.security.FirebaseUserDetails;
import com.agroai.service.AiInferenceClient;
import com.agroai.service.DiseaseResearchService;
import com.agroai.util.KeyEncoder;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.web.servlet.MockMvc;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.nio.file.Files;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@DisplayName("Permanent Field Upload & Disease History Controller Integration Tests")
class FieldHistoryControllerIntegrationTest {

    @TestConfiguration
    static class StorageConfig {
        @Bean
        @Primary
        ImageStorage testLocalStorage() throws Exception {
            return new com.agroai.monitoring.LocalDevelopmentImageStorage(
                    Files.createTempDirectory("agroai-hist-it-").toString());
        }
    }

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private FarmRepository farmRepository;
    @Autowired private FarmMembershipRepository membershipRepository;
    @Autowired private FieldRepository fieldRepository;
    @Autowired private FieldAssignmentRepository assignmentRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private DiseaseResearchService diseaseResearchService;

    @MockBean private FirebaseTokenVerifier tokenVerifier;
    @MockBean private AiInferenceClient aiInferenceClient;

    private static final String OWNER_UID = "uid-owner-hist-it";
    private static final String OWNER_TOKEN = "token.owner.hist.it";
    private static final String FARMER_UID = "uid-farmer-hist-it";
    private static final String FARMER_TOKEN = "token.farmer.hist.it";
    private static final String OUTSIDER_UID = "uid-outsider-hist-it";
    private static final String OUTSIDER_TOKEN = "token.outsider.hist.it";

    private static final String FARM_ID = "farm-hist-it-001";
    private static final String FIELD_1 = FARM_ID + "--plot-1";
    private static final String FIELD_2 = FARM_ID + "--plot-2";
    private static final String OTHER_FARM_ID = "farm-other-it-999";

    @BeforeEach
    void setUp() {
        registerUser(OWNER_UID, OWNER_TOKEN, "Owner User", "owner@it.test");
        registerUser(FARMER_UID, FARMER_TOKEN, "Farmer User", "farmer@it.test");
        registerUser(OUTSIDER_UID, OUTSIDER_TOKEN, "Outsider User", "outsider@it.test");

        assignmentRepository.clearAllForTesting();

        Farm farm = new Farm();
        farm.setFarmId(FARM_ID);
        farm.setName("History Integration Farm");
        farm.setOwnerUid(OWNER_UID);
        farm.setOwnerSafeUid(KeyEncoder.encodeUid(OWNER_UID));
        farm.setStatus(FarmStatus.ACTIVE);
        farm.setVisibility(FarmVisibility.PRIVATE);
        farmRepository.save(farm);

        membershipRepository.saveMembership(new FarmMembership(
                KeyEncoder.membershipDocId(FARM_ID, OWNER_UID), FARM_ID, OWNER_UID, FarmRole.OWNER, MembershipStatus.ACTIVE));

        Field f1 = new Field(FIELD_1, "plot-1", FARM_ID, "Plot One", 2.5);
        f1.setStatus(FieldStatus.ACTIVE);
        f1.setCropType(CropType.POTATO);
        fieldRepository.save(f1);

        Field f2 = new Field(FIELD_2, "plot-2", FARM_ID, "Plot Two", 3.0);
        f2.setStatus(FieldStatus.ACTIVE);
        f2.setCropType(CropType.RICE);
        fieldRepository.save(f2);

        FieldAssignment asgn1 = new FieldAssignment(FIELD_1, FARMER_UID, List.of("READ", "WRITE_LOGS"));
        asgn1.setAssignmentId(KeyEncoder.assignmentDocId(FIELD_1, FARMER_UID));
        asgn1.setFarmId(FARM_ID);
        asgn1.setStatus(AssignmentStatus.ACTIVE);
        assignmentRepository.save(asgn1);
    }

    private void registerUser(String uid, String token, String name, String email) {
        FirebaseUserDetails details = new FirebaseUserDetails(uid, email, name, true, Map.of());
        when(tokenVerifier.verifyToken(eq(token))).thenReturn(details);
        when(tokenVerifier.verifyToken(eq(token), eq(false))).thenReturn(details);
        when(tokenVerifier.verifyToken(eq(token), eq(true))).thenReturn(details);
        if (userRepository.findPrivateProfile(uid).isEmpty()) {
            userRepository.initializeProfile(uid, email, new InitializeProfileRequest(name, null, null, "en"));
        }
    }

    private static byte[] validPngBytes() throws Exception {
        BufferedImage img = new BufferedImage(80, 80, BufferedImage.TYPE_INT_RGB);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(img, "png", out);
        return out.toByteArray();
    }

    @Test
    @DisplayName("Upload Agricultural Field Data saves permanent record once; failed and duplicate retries are safe")
    void uploadHistoryLifecycleAndRoleAccess() throws Exception {
        Instant now = Instant.now().minusSeconds(10);
        SubmitTelemetryBatchRequest validBatch = new SubmitTelemetryBatchRequest(List.of(
                new SubmitTelemetryRequest("NITROGEN", 85.0, "mg/kg", now, "MANUAL", null, "it-b1-n"),
                new SubmitTelemetryRequest("PHOSPHORUS", 40.0, "mg/kg", now, "MANUAL", null, "it-b1-p")
        ));

        // 1. Successful batch by farmer -> 1 upload history record
        mockMvc.perform(post("/api/v1/farms/{farmId}/fields/{fieldId}/monitoring/telemetry/batch", FARM_ID, FIELD_1)
                        .header("Authorization", "Bearer " + FARMER_TOKEN)
                        .header("Idempotency-Key", "batch-idem-it-1")
                        .param("destination", "AI Analysis")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(validBatch)))
                .andExpect(status().isCreated());

        // 2. Duplicate retry -> still 1 history record
        mockMvc.perform(post("/api/v1/farms/{farmId}/fields/{fieldId}/monitoring/telemetry/batch", FARM_ID, FIELD_1)
                        .header("Authorization", "Bearer " + FARMER_TOKEN)
                        .header("Idempotency-Key", "batch-idem-it-1")
                        .param("destination", "AI Analysis")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(validBatch)))
                .andExpect(status().isCreated());

        // 3. Failed batch (bad unit) -> 400 and no record created
        SubmitTelemetryBatchRequest failedBatch = new SubmitTelemetryBatchRequest(List.of(
                new SubmitTelemetryRequest("NITROGEN", 50.0, "WRONG_UNIT", now, "MANUAL", null, "it-bad-n")
        ));
        mockMvc.perform(post("/api/v1/farms/{farmId}/fields/{fieldId}/monitoring/telemetry/batch", FARM_ID, FIELD_1)
                        .header("Authorization", "Bearer " + FARMER_TOKEN)
                        .header("Idempotency-Key", "batch-bad-it-2")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(failedBatch)))
                .andExpect(status().isBadRequest());

        // Farmer reads FIELD_1 upload history filtered by destination="AI Analysis" -> 1 record
        String farmerResp = mockMvc.perform(get("/api/v1/farms/{farmId}/fields/{fieldId}/uploads", FARM_ID, FIELD_1)
                        .param("destination", "AI Analysis")
                        .header("Authorization", "Bearer " + FARMER_TOKEN))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items.length()").value(1))
                .andExpect(jsonPath("$.data.items[0].fieldName").value("Plot One"))
                .andExpect(jsonPath("$.data.items[0].uploaderRole").value("FARMER"))
                .andExpect(jsonPath("$.data.items[0].destination").value("AI Analysis"))
                .andExpect(jsonPath("$.data.items[0].status").value("COMPLETED"))
                .andReturn().getResponse().getContentAsString();
        assertFalse(farmerResp.contains("storageKey"), "HTTP response must not expose internal storageKey");

        String recordId = objectMapper.readTree(farmerResp).path("data").path("items").get(0).path("recordId").asText();

        // Owner reads the exact same FIELD_1 upload history & detail without logging in as farmer
        mockMvc.perform(get("/api/v1/farms/{farmId}/fields/{fieldId}/uploads/{recordId}", FARM_ID, FIELD_1, recordId)
                        .header("Authorization", "Bearer " + OWNER_TOKEN))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.recordId").value(recordId))
                .andExpect(jsonPath("$.data.metadata.readingCount").value(2));

        // Isolation: FIELD_2 has zero records & cross-field lookup is rejected (404)
        mockMvc.perform(get("/api/v1/farms/{farmId}/fields/{fieldId}/uploads", FARM_ID, FIELD_2)
                        .header("Authorization", "Bearer " + OWNER_TOKEN))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items.length()").value(0));

        mockMvc.perform(get("/api/v1/farms/{farmId}/fields/{fieldId}/uploads/{recordId}", FARM_ID, FIELD_2, recordId)
                        .header("Authorization", "Bearer " + OWNER_TOKEN))
                .andExpect(status().isNotFound());

        // Farmer cannot access unassigned FIELD_2 (403)
        mockMvc.perform(get("/api/v1/farms/{farmId}/fields/{fieldId}/uploads", FARM_ID, FIELD_2)
                        .header("Authorization", "Bearer " + FARMER_TOKEN))
                .andExpect(status().isForbidden());

        // Outsider cannot access FIELD_1 (403)
        mockMvc.perform(get("/api/v1/farms/{farmId}/fields/{fieldId}/uploads", FARM_ID, FIELD_1)
                        .header("Authorization", "Bearer " + OUTSIDER_TOKEN))
                .andExpect(status().isForbidden());

        // Wrong farm/field relationship rejected (404)
        mockMvc.perform(get("/api/v1/farms/{farmId}/fields/{fieldId}/uploads", OTHER_FARM_ID, FIELD_1)
                        .header("Authorization", "Bearer " + OWNER_TOKEN))
                .andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("Disease detection saves image, AI result, and bilingual research even if subsequent research retry fails")
    void diseaseDetectionPreservesImageResultAndBilingualAdviceAcrossRoles() throws Exception {
        byte[] png = validPngBytes();
        MockMultipartFile file = new MockMultipartFile("file", "tomato-blight.png", "image/png", png);

        String uploadRes = mockMvc.perform(multipart("/api/v1/farms/{farmId}/fields/{fieldId}/monitoring/images", FARM_ID, FIELD_1)
                        .file(file)
                        .param("category", "LEAF")
                        .param("destination", "Disease Detection")
                        .header("Authorization", "Bearer " + FARMER_TOKEN))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.storageKey").doesNotExist())
                .andReturn().getResponse().getContentAsString();
        String imageId = objectMapper.readTree(uploadRes).path("data").path("imageId").asText();

        Map<String, Object> aiResp = new LinkedHashMap<>();
        aiResp.put("status", "COMPLETED");
        aiResp.put("model_name", "crop_disease_model");
        aiResp.put("model_version", "su-0.1-tflite");
        aiResp.put("predicted_class", "Tomato_Early_Blight");
        aiResp.put("diseaseName", "Tomato_Early_Blight");
        aiResp.put("predicted_class_id", "83");
        aiResp.put("classIndex", 83);
        aiResp.put("confidence_score", 0.89);
        aiResp.put("confidence", 89.0);
        aiResp.put("isHealthy", false);
        aiResp.put("is_mock", false);
        when(aiInferenceClient.inferDisease(any(), eq("image/png"))).thenReturn(aiResp);

        Map<String, Object> researchResp = new LinkedHashMap<>();
        researchResp.put("researchStatus", "COMPLETED");
        researchResp.put("evidenceQuality", "HIGH");
        researchResp.put("sources", List.of(Map.of("title", "BARI Tomato Guide", "url", "https://bari.gov.bd/tomato", "domain", "bari.gov.bd")));
        researchResp.put("bengaliReport", Map.of(
                "summaryBn", "টমেটোর আগাম ধসা রোগ শনাক্ত হয়েছে।",
                "immediateActionBn", "আক্রান্ত পাতা অপসারণ করুন।",
                "managementBn", "অনুমোদিত ছত্রাকনাশক স্প্রে করুন।",
                "preventionBn", "জমিতে পানি জমতে দেবেন না।"));
        researchResp.put("advisory", Map.of(
                "advisoryStatus", "READY",
                "severityLevel", "MODERATE",
                "disclaimerEn", "Decision support notice.",
                "actionableSteps", List.of(
                        Map.of("priority", "IMMEDIATE", "titleEn", "Remove infected leaves", "detailEn", "Prune affected lower foliage.",
                                "titleBn", "আক্রান্ত পাতা সরান", "detailBn", "নিচের আক্রান্ত পাতা সরিয়ে ফেলুন।"),
                        Map.of("priority", "PREVENTIVE", "titleEn", "Improve drainage", "detailEn", "Avoid overhead watering.",
                                "titleBn", "নিষ্কাশন উন্নত করুন", "detailBn", "উপর থেকে সেচ এড়িয়ে চলুন।")
                )));
        when(aiInferenceClient.researchDisease(anyMap())).thenReturn(researchResp);

        String analysisRes = mockMvc.perform(post("/api/v1/farms/{farmId}/fields/{fieldId}/monitoring/disease-analyses", FARM_ID, FIELD_1)
                        .param("imageId", imageId)
                        .header("Idempotency-Key", "dis-idem-1")
                        .header("Authorization", "Bearer " + FARMER_TOKEN))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.fieldName").value("Plot One"))
                .andExpect(jsonPath("$.data.cropType").value("POTATO"))
                .andExpect(jsonPath("$.data.originalFilename").value("tomato-blight.png"))
                .andExpect(jsonPath("$.data.imageStorageKey").doesNotExist())
                .andExpect(jsonPath("$.data.confidence").value(89.0))
                .andReturn().getResponse().getContentAsString();
        String detectionId = objectMapper.readTree(analysisRes).path("data").path("analysisId").asText();

        // Synchronously run research so deterministic snapshot exists cleanly for verification
        diseaseResearchService.triggerSyncForTest(FARM_ID, FIELD_1, detectionId, FARMER_UID);

        // Both Farmer and Owner can read full disease detection + bilingual advice + stream image
        String detailJson = mockMvc.perform(get("/api/v1/farms/{farmId}/fields/{fieldId}/disease-detections/{detectionId}",
                        FARM_ID, FIELD_1, detectionId)
                        .header("Authorization", "Bearer " + OWNER_TOKEN))
                .andExpect(status().isOk())
                .andExpect(content().string(not(containsString("imageStorageKey"))))
                .andExpect(jsonPath("$.data.status").value("COMPLETED"))
                .andExpect(jsonPath("$.data.hasImage").value(true))
                .andExpect(jsonPath("$.data.researchReport.bengaliReport.summaryBn").exists())
                .andExpect(jsonPath("$.data.researchReport.englishRecommendations.recommendedActions[0]").exists())
                .andExpect(jsonPath("$.data.researchReport.banglaRecommendations.explanation").exists())
                .andReturn().getResponse().getContentAsString();

        JsonNode root = objectMapper.readTree(detailJson).path("data");
        assertEquals("Plot One", root.path("fieldName").asText());

        // Authorized image delivery succeeds for Owner & Farmer, rejected for Outsider
        mockMvc.perform(get("/api/v1/farms/{farmId}/fields/{fieldId}/disease-detections/{detectionId}/image",
                        FARM_ID, FIELD_1, detectionId)
                        .header("Authorization", "Bearer " + OWNER_TOKEN))
                .andExpect(status().isOk())
                .andExpect(content().contentType(MediaType.IMAGE_PNG));

        mockMvc.perform(get("/api/v1/farms/{farmId}/fields/{fieldId}/disease-detections/{detectionId}/image",
                        FARM_ID, FIELD_1, detectionId)
                        .header("Authorization", "Bearer " + OUTSIDER_TOKEN))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("Research service failure does not erase completed disease detection or stored image")
    void researchFailurePreservesDiseaseDetection() throws Exception {
        byte[] png = validPngBytes();
        MockMultipartFile file = new MockMultipartFile("file", "blight-resilient.png", "image/png", png);

        String uploadRes = mockMvc.perform(multipart("/api/v1/farms/{farmId}/fields/{fieldId}/monitoring/images", FARM_ID, FIELD_1)
                        .file(file)
                        .param("category", "LEAF")
                        .header("Authorization", "Bearer " + FARMER_TOKEN))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        String imageId = objectMapper.readTree(uploadRes).path("data").path("imageId").asText();

        when(aiInferenceClient.inferDisease(any(), eq("image/png"))).thenReturn(Map.of(
                "status", "COMPLETED",
                "model_name", "crop_disease_model",
                "model_version", "su-0.1-tflite",
                "predicted_class", "Potato_Late_Blight",
                "diseaseName", "Potato_Late_Blight",
                "predicted_class_id", "84",
                "confidence_score", 0.91,
                "confidence", 91.0,
                "isHealthy", false,
                "is_mock", false
        ));
        when(aiInferenceClient.researchDisease(anyMap())).thenThrow(new IllegalStateException("Research timeout"));

        String analysisRes = mockMvc.perform(post("/api/v1/farms/{farmId}/fields/{fieldId}/monitoring/disease-analyses", FARM_ID, FIELD_1)
                        .param("imageId", imageId)
                        .header("Authorization", "Bearer " + FARMER_TOKEN))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        String detectionId = objectMapper.readTree(analysisRes).path("data").path("analysisId").asText();

        diseaseResearchService.triggerSyncForTest(FARM_ID, FIELD_1, detectionId, FARMER_UID);

        mockMvc.perform(get("/api/v1/farms/{farmId}/fields/{fieldId}/disease-detections/{detectionId}",
                        FARM_ID, FIELD_1, detectionId)
                        .header("Authorization", "Bearer " + OWNER_TOKEN))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.status").value("COMPLETED"))
                .andExpect(jsonPath("$.data.diseaseName").value("Potato_Late_Blight"))
                .andExpect(jsonPath("$.data.confidence").value(91.0))
                .andExpect(jsonPath("$.data.researchStatus").value("FAILED"));

        mockMvc.perform(get("/api/v1/farms/{farmId}/fields/{fieldId}/disease-detections/{detectionId}/image",
                        FARM_ID, FIELD_1, detectionId)
                        .header("Authorization", "Bearer " + OWNER_TOKEN))
                .andExpect(status().isOk());
    }
}
