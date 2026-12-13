package com.agroai.controller;

import com.agroai.dto.InitializeProfileRequest;
import com.agroai.dto.SubmitTelemetryRequest;
import com.agroai.model.AssignmentStatus;
import com.agroai.model.CropType;
import com.agroai.model.Farm;
import com.agroai.model.FarmMembership;
import com.agroai.model.FarmRole;
import com.agroai.model.FarmStatus;
import com.agroai.model.FarmVisibility;
import com.agroai.model.Field;
import com.agroai.model.FieldAssignment;
import com.agroai.model.FieldStatus;
import com.agroai.model.IrrigationType;
import com.agroai.model.MembershipStatus;
import com.agroai.model.SoilType;
import com.agroai.monitoring.ImageStorage;
import com.agroai.repository.FarmMembershipRepository;
import com.agroai.repository.FarmRepository;
import com.agroai.repository.FieldAssignmentRepository;
import com.agroai.repository.FieldMonitoringRepository;
import com.agroai.repository.FieldRepository;
import com.agroai.repository.UserRepository;
import com.agroai.security.FirebaseTokenVerifier;
import com.agroai.security.FirebaseUserDetails;
import com.agroai.service.AiInferenceClient;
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

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@DisplayName("Strict Cross-Field & Cross-Farm History Isolation Integration Tests")
class CrossFieldHistoryIsolationIntegrationTest {

    @TestConfiguration
    static class StorageConfig {
        @Bean
        @Primary
        ImageStorage isolationLocalStorage() throws Exception {
            return new com.agroai.monitoring.LocalDevelopmentImageStorage(
                    Files.createTempDirectory("agroai-cross-field-it-").toString());
        }
    }

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private FarmRepository farmRepository;
    @Autowired private FarmMembershipRepository membershipRepository;
    @Autowired private FieldRepository fieldRepository;
    @Autowired private FieldAssignmentRepository assignmentRepository;
    @Autowired private FieldMonitoringRepository monitoringRepository;
    @Autowired private UserRepository userRepository;

    @MockBean private FirebaseTokenVerifier tokenVerifier;
    @MockBean private AiInferenceClient aiClient;

    private static final String OWNER_UID = "uid-owner-iso-01";
    private static final String OWNER_TOKEN = "tok.owner.iso.01";
    private static final String RICE_FARMER_UID = "uid-rice-farmer-01";
    private static final String RICE_FARMER_TOKEN = "tok.rice.farmer.01";
    private static final String OTHER_OWNER_UID = "uid-owner-iso-02";
    private static final String OTHER_OWNER_TOKEN = "tok.owner.iso.02";

    private static final String FARM_1 = "farm-iso-001";
    private static final String POTATO_FIELD = FARM_1 + "--potato-zone";
    private static final String RICE_FIELD = FARM_1 + "--rice-zone";
    private static final String TOMATO_FIELD = FARM_1 + "--tomato-farm1";
    private static final String FARM_2 = "farm-iso-002";
    private static final String FARM_2_TOMATO_FIELD = FARM_2 + "--tomato-zone";

    private byte[] tinyPng;

    @BeforeEach
    void setUp() throws Exception {
        registerUser(OWNER_UID, OWNER_TOKEN, "Farm Owner", "owner@iso.test");
        registerUser(RICE_FARMER_UID, RICE_FARMER_TOKEN, "Rice Farmer", "rice@iso.test");
        registerUser(OTHER_OWNER_UID, OTHER_OWNER_TOKEN, "Other Owner", "other@iso.test");

        assignmentRepository.clearAllForTesting();

        seedFarm(FARM_1, "Primary Holding", OWNER_UID);
        seedFarm(FARM_2, "Secondary Holding", OTHER_OWNER_UID);

        seedField(FARM_1, POTATO_FIELD, "potato-zone", "Potato Field", CropType.POTATO);
        seedField(FARM_1, RICE_FIELD, "rice-zone", "Rice Field", CropType.RICE);
        seedField(FARM_1, TOMATO_FIELD, "tomato-farm1", "Tomato Field Farm A", CropType.VEGETABLES);
        seedField(FARM_2, FARM_2_TOMATO_FIELD, "tomato-zone", "Tomato Field", CropType.POTATO);

        FieldAssignment riceAssignment = new FieldAssignment(RICE_FIELD, RICE_FARMER_UID, List.of("READ", "WRITE_LOGS", "TELEMETRY"));
        riceAssignment.setAssignmentId(KeyEncoder.assignmentDocId(RICE_FIELD, RICE_FARMER_UID));
        riceAssignment.setFarmId(FARM_1);
        riceAssignment.setStatus(AssignmentStatus.ACTIVE);
        assignmentRepository.save(riceAssignment);

        BufferedImage img = new BufferedImage(80, 80, BufferedImage.TYPE_INT_RGB);
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        ImageIO.write(img, "png", baos);
        tinyPng = baos.toByteArray();

        when(aiClient.availability()).thenReturn(Map.of("available", true, "status", "AVAILABLE"));
        when(aiClient.inferTabular(anyMap())).thenReturn(Map.of(
                "water_need", "Moderate",
                "field_status", "Healthy",
                "water_need_confidence", 0.91,
                "field_status_confidence", 0.94,
                "recommended_crop", "rice",
                "crop_confidence", 0.97,
                "model_version", "tabular-v2"
        ));
    }

    @Test
    @DisplayName("Potato Field and Rice Field in same farm never share uploads, disease detections, research, telemetry, analyses, irrigation, or activity logs")
    void enforcesStrictPerFieldHistoryIsolationAcrossAllCategories() throws Exception {
        // 1. Seed distinct Potato vs Rice vs Farm1 Tomato vs Farm2 Potato disease scans + uploads + research
        String potatoDiseaseId = seedDiseaseWorkflow(FARM_1, POTATO_FIELD, "potato-leaf.png", "Potato_Common_Scab", "Potato");
        String riceDiseaseId = seedDiseaseWorkflow(FARM_1, RICE_FIELD, "rice-leaf.png", "Rice_Blast", "Rice");
        seedDiseaseWorkflow(FARM_1, TOMATO_FIELD, "farm1-tomato.png", "Tomato_Septoria_Leaf_Spot", "TomatoFarm1");
        String farm2DiseaseId = seedDiseaseWorkflow(FARM_2, FARM_2_TOMATO_FIELD, "tomato-leaf.png", "Tomato_Late_Blight", "Tomato", OTHER_OWNER_TOKEN);

        // 2. Seed distinct Telemetry, Agronomic Analyses & Irrigation Plans
        submitTelemetryAndAgri(FARM_1, POTATO_FIELD, 41.0, OWNER_TOKEN);
        submitTelemetryAndAgri(FARM_1, RICE_FIELD, 79.0, OWNER_TOKEN);

        mockMvc.perform(post("/api/v1/farms/{farmId}/fields/{fieldId}/monitoring/irrigation-plans", FARM_1, POTATO_FIELD)
                        .header("Authorization", "Bearer " + OWNER_TOKEN))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.fieldId").value(POTATO_FIELD));
        mockMvc.perform(post("/api/v1/farms/{farmId}/fields/{fieldId}/monitoring/irrigation-plans", FARM_1, RICE_FIELD)
                        .header("Authorization", "Bearer " + OWNER_TOKEN))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.fieldId").value(RICE_FIELD));

        // 3. Seed legacy farm-wide disease & upload documents WITHOUT fieldId (missing field association)
        Map<String, Object> legacyMissingFieldDisease = new LinkedHashMap<>();
        legacyMissingFieldDisease.put("analysisId", "legacy-no-field-dis-1");
        legacyMissingFieldDisease.put("analysisType", "DISEASE_DETECTION");
        legacyMissingFieldDisease.put("farmId", FARM_1);
        legacyMissingFieldDisease.put("diseaseName", "Cotton_Aphids");
        legacyMissingFieldDisease.put("status", "COMPLETED");
        legacyMissingFieldDisease.put("createdAtEpochMs", System.currentTimeMillis() + 5000);
        monitoringRepository.createWithActivity("ai_analysis_results", "legacy-no-field-dis-1", legacyMissingFieldDisease,
                Map.of("eventId", "evt-leg-dis-1", "farmId", FARM_1, "eventType", "LEGACY_SEED", "createdAtEpochMs", 1L));

        Map<String, Object> legacyMissingFieldUpload = new LinkedHashMap<>();
        legacyMissingFieldUpload.put("recordId", "legacy-no-field-upl-1");
        legacyMissingFieldUpload.put("farmId", FARM_1);
        legacyMissingFieldUpload.put("originalFilename", "papaya-legacy.jpg");
        legacyMissingFieldUpload.put("status", "COMPLETED");
        legacyMissingFieldUpload.put("createdAtEpochMs", System.currentTimeMillis() + 5000);
        monitoringRepository.createWithActivity("field_upload_history", "legacy-no-field-upl-1", legacyMissingFieldUpload,
                Map.of("eventId", "evt-leg-upl-1", "farmId", FARM_1, "eventType", "LEGACY_SEED", "createdAtEpochMs", 1L));

        // 4. Verify Potato Field returns ONLY Potato records (never Rice, Tomato, or missing-field Cotton/Papaya)
        assertFieldScopedList("/api/v1/farms/" + FARM_1 + "/fields/" + POTATO_FIELD + "/uploads", OWNER_TOKEN,
                "potato-leaf.png", List.of("rice-leaf.png", "farm1-tomato.png", "tomato-leaf.png", "papaya-legacy.jpg"));
        assertFieldScopedList("/api/v1/farms/" + FARM_1 + "/fields/" + POTATO_FIELD + "/disease-detections", OWNER_TOKEN,
                "Potato_Common_Scab", List.of("Rice_Blast", "Tomato_Septoria_Leaf_Spot", "Tomato_Late_Blight", "Cotton_Aphids"));
        assertFieldScopedList("/api/v1/farms/" + FARM_1 + "/fields/" + POTATO_FIELD + "/monitoring/disease-analyses", OWNER_TOKEN,
                "Potato_Common_Scab", List.of("Rice_Blast", "Tomato_Septoria_Leaf_Spot", "Tomato_Late_Blight", "Cotton_Aphids"));
        assertFieldScopedList("/api/v1/farms/" + FARM_1 + "/fields/" + POTATO_FIELD + "/monitoring/research", OWNER_TOKEN,
                "Potato_Common_Scab", List.of("Rice_Blast", "Tomato_Septoria_Leaf_Spot", "Tomato_Late_Blight"));
        assertFieldScopedList("/api/v1/farms/" + FARM_1 + "/fields/" + POTATO_FIELD + "/monitoring/agricultural-analyses", OWNER_TOKEN,
                POTATO_FIELD, List.of(RICE_FIELD, TOMATO_FIELD, FARM_2_TOMATO_FIELD));
        assertFieldScopedList("/api/v1/farms/" + FARM_1 + "/fields/" + POTATO_FIELD + "/monitoring/irrigation-plans", OWNER_TOKEN,
                POTATO_FIELD, List.of(RICE_FIELD, TOMATO_FIELD, FARM_2_TOMATO_FIELD));
        assertFieldScopedList("/api/v1/farms/" + FARM_1 + "/fields/" + POTATO_FIELD + "/monitoring/history", OWNER_TOKEN,
                POTATO_FIELD, List.of(RICE_FIELD, TOMATO_FIELD, FARM_2_TOMATO_FIELD));
        assertFieldScopedList("/api/v1/farms/" + FARM_1 + "/fields/" + POTATO_FIELD + "/monitoring/telemetry", OWNER_TOKEN,
                POTATO_FIELD, List.of(RICE_FIELD, TOMATO_FIELD, FARM_2_TOMATO_FIELD));

        // 5. Verify Rice Field returns ONLY Rice records
        assertFieldScopedList("/api/v1/farms/" + FARM_1 + "/fields/" + RICE_FIELD + "/uploads", RICE_FARMER_TOKEN,
                "rice-leaf.png", List.of("potato-leaf.png", "farm1-tomato.png", "tomato-leaf.png", "papaya-legacy.jpg"));
        assertFieldScopedList("/api/v1/farms/" + FARM_1 + "/fields/" + RICE_FIELD + "/disease-detections", RICE_FARMER_TOKEN,
                "Rice_Blast", List.of("Potato_Common_Scab", "Tomato_Septoria_Leaf_Spot", "Tomato_Late_Blight", "Cotton_Aphids"));
        assertFieldScopedList("/api/v1/farms/" + FARM_1 + "/fields/" + RICE_FIELD + "/monitoring/research", RICE_FARMER_TOKEN,
                "Rice_Blast", List.of("Potato_Common_Scab", "Tomato_Septoria_Leaf_Spot", "Tomato_Late_Blight"));

        // Verify Tomato Field (Farm 1) returns ONLY Farm 1 Tomato records
        assertFieldScopedList("/api/v1/farms/" + FARM_1 + "/fields/" + TOMATO_FIELD + "/disease-detections", OWNER_TOKEN,
                "Tomato_Septoria_Leaf_Spot", List.of("Potato_Common_Scab", "Rice_Blast", "Tomato_Late_Blight", "Cotton_Aphids"));

        // 6. Verify Unified Field Intelligence stays strictly isolated
        String potatoIntel = mockMvc.perform(get("/api/v1/farms/{farmId}/fields/{fieldId}/monitoring/intelligence", FARM_1, POTATO_FIELD)
                        .header("Authorization", "Bearer " + OWNER_TOKEN))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.cropType").value("POTATO"))
                .andReturn().getResponse().getContentAsString();
        assertTrue(potatoIntel.contains("Potato_Common_Scab"));
        assertFalse(potatoIntel.contains("Rice_Blast"));

        // 7. Cross-field and cross-farm ID probing rejected
        mockMvc.perform(get("/api/v1/farms/{farmId}/fields/{fieldId}/disease-detections/{id}", FARM_1, POTATO_FIELD, riceDiseaseId)
                        .header("Authorization", "Bearer " + OWNER_TOKEN))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/v1/farms/{farmId}/fields/{fieldId}/monitoring/disease-analyses/{id}/research", FARM_1, POTATO_FIELD, riceDiseaseId)
                        .header("Authorization", "Bearer " + OWNER_TOKEN))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/v1/farms/{farmId}/fields/{fieldId}/disease-detections/{id}", FARM_1, POTATO_FIELD, farm2DiseaseId)
                        .header("Authorization", "Bearer " + OWNER_TOKEN))
                .andExpect(status().isNotFound());

        // 8. Farmer assigned ONLY to Rice Field gets 403 on Potato Field and batch latest endpoints omit Potato Field
        mockMvc.perform(get("/api/v1/farms/{farmId}/fields/{fieldId}/disease-detections", FARM_1, POTATO_FIELD)
                        .header("Authorization", "Bearer " + RICE_FARMER_TOKEN))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/v1/farms/{farmId}/fields/{fieldId}/uploads", FARM_1, POTATO_FIELD)
                        .header("Authorization", "Bearer " + RICE_FARMER_TOKEN))
                .andExpect(status().isForbidden());

        String latestFarmDisease = mockMvc.perform(get("/api/v1/farms/{farmId}/monitoring/disease-analyses/latest", FARM_1)
                        .header("Authorization", "Bearer " + RICE_FARMER_TOKEN))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        assertTrue(latestFarmDisease.contains("Rice_Blast"));
        assertFalse(latestFarmDisease.contains("Potato_Common_Scab"));

        String latestFarmAgri = mockMvc.perform(get("/api/v1/farms/{farmId}/monitoring/agricultural-analyses/latest", FARM_1)
                        .header("Authorization", "Bearer " + RICE_FARMER_TOKEN))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        assertTrue(latestFarmAgri.contains(RICE_FIELD));
        assertFalse(latestFarmAgri.contains(POTATO_FIELD));
        assertFalse(latestFarmAgri.contains(TOMATO_FIELD));

        String latestFarmTelemetry = mockMvc.perform(get("/api/v1/farms/{farmId}/monitoring/telemetry/latest", FARM_1)
                        .header("Authorization", "Bearer " + RICE_FARMER_TOKEN))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        assertTrue(latestFarmTelemetry.contains(RICE_FIELD));
        assertFalse(latestFarmTelemetry.contains(POTATO_FIELD));
        assertFalse(latestFarmTelemetry.contains(TOMATO_FIELD));

        // Farm 1 Owner is forbidden from Farm 2's Potato field
        mockMvc.perform(get("/api/v1/farms/{farmId}/fields/{fieldId}/disease-detections", FARM_2, FARM_2_TOMATO_FIELD)
                        .header("Authorization", "Bearer " + OWNER_TOKEN))
                .andExpect(status().isForbidden());

        // 9. Pagination stays field-isolated & rejects cross-field cursor
        seedDiseaseWorkflow(FARM_1, POTATO_FIELD, "potato-leaf-2.png", "Potato_Dry_Rot", "Potato");
        String page1Body = mockMvc.perform(get("/api/v1/farms/{farmId}/fields/{fieldId}/disease-detections", FARM_1, POTATO_FIELD)
                        .param("size", "1")
                        .header("Authorization", "Bearer " + OWNER_TOKEN))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.hasNext").value(true))
                .andReturn().getResponse().getContentAsString();
        String cursor = objectMapper.readTree(page1Body).path("data").path("nextCursor").asText();
        assertFalse(cursor.isBlank());

        String page2Body = mockMvc.perform(get("/api/v1/farms/{farmId}/fields/{fieldId}/disease-detections", FARM_1, POTATO_FIELD)
                        .param("size", "1")
                        .param("cursor", cursor)
                        .header("Authorization", "Bearer " + OWNER_TOKEN))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        assertTrue(page2Body.contains("Potato_"));
        assertFalse(page2Body.contains("Rice_Blast"));
        assertFalse(page2Body.contains("Cotton_Aphids"));

        mockMvc.perform(get("/api/v1/farms/{farmId}/fields/{fieldId}/disease-detections", FARM_1, RICE_FIELD)
                        .param("size", "1")
                        .param("cursor", cursor)
                        .header("Authorization", "Bearer " + OWNER_TOKEN))
                .andExpect(status().isBadRequest());

        // Repository rejects blank/missing fieldId directly
        assertThrows(IllegalArgumentException.class,
                () -> monitoringRepository.page("ai_analysis_results", FARM_1, "", null, 10, Map.of(), null, null));
        assertNotNull(potatoDiseaseId);
    }

    private String seedDiseaseWorkflow(String farmId, String fieldId, String filename, String diseaseClass, String cropPrefix) throws Exception {
        return seedDiseaseWorkflow(farmId, fieldId, filename, diseaseClass, cropPrefix, OWNER_TOKEN);
    }

    private String seedDiseaseWorkflow(String farmId, String fieldId, String filename, String diseaseClass, String cropPrefix, String token) throws Exception {
        MockMultipartFile file = new MockMultipartFile("file", filename, "image/png", tinyPng);
        String imgResp = mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart(
                                "/api/v1/farms/{farmId}/fields/{fieldId}/monitoring/images", farmId, fieldId)
                        .file(file)
                        .param("category", "LEAF")
                        .param("destination", "Disease Detection")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        String imageId = objectMapper.readTree(imgResp).path("data").path("imageId").asText();

        when(aiClient.inferDisease(any(byte[].class), any(String.class))).thenReturn(Map.of(
                "status", "COMPLETED",
                "predicted_class", diseaseClass,
                "diseaseName", diseaseClass,
                "predicted_class_id", 1,
                "confidence_score", 0.92,
                "confidence", 92.0,
                "isHealthy", false,
                "model_name", "crop_disease_model",
                "model_version", "v1"
        ));
        when(aiClient.researchDisease(anyMap())).thenReturn(Map.of(
                "researchStatus", "COMPLETED",
                "advisory", Map.of("disclaimerEn", cropPrefix + " field advisory only", "actionableSteps", List.of()),
                "bengaliReport", Map.of("overviewBn", cropPrefix + " রোগের পরামর্শ")
        ));

        String diseaseResp = mockMvc.perform(post("/api/v1/farms/{farmId}/fields/{fieldId}/monitoring/disease-analyses", farmId, fieldId)
                        .param("imageId", imageId)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        String analysisId = objectMapper.readTree(diseaseResp).path("data").path("analysisId").asText();

        for (int attempt = 0; attempt < 40; attempt++) {
            String detailResp = mockMvc.perform(get("/api/v1/farms/{farmId}/fields/{fieldId}/disease-detections/{id}",
                            farmId, fieldId, analysisId)
                            .header("Authorization", "Bearer " + token))
                    .andExpect(status().isOk())
                    .andReturn().getResponse().getContentAsString();
            String rStatus = objectMapper.readTree(detailResp).path("data").path("researchStatus").asText("");
            if ("COMPLETED".equals(rStatus) || "FAILED".equals(rStatus) || "PARTIALLY_COMPLETED".equals(rStatus)) {
                break;
            }
            Thread.sleep(50);
        }
        return analysisId;
    }

    private void submitTelemetryAndAgri(String farmId, String fieldId, double soilMoisture, String token) throws Exception {
        Map<String, Object> req = new LinkedHashMap<>();
        req.put("readings", List.of(
                new SubmitTelemetryRequest("SOIL_MOISTURE", soilMoisture, "%", Instant.now().minusSeconds(60), "MANUAL", null, "evt-" + fieldId)
        ));
        mockMvc.perform(post("/api/v1/farms/{farmId}/fields/{fieldId}/monitoring/telemetry/batch", farmId, fieldId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(req))
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isCreated());
        mockMvc.perform(post("/api/v1/farms/{farmId}/fields/{fieldId}/monitoring/agricultural-analyses", farmId, fieldId)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isCreated());
    }

    private void assertFieldScopedList(String url, String token, String expectedSubstring, List<String> forbiddenSubstrings) throws Exception {
        String body = mockMvc.perform(get(url).header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        JsonNode root = objectMapper.readTree(body);
        assertTrue(root.path("success").asBoolean());
        assertTrue(body.contains(expectedSubstring), "Expected '" + expectedSubstring + "' in " + url + " response: " + body);
        for (String forbidden : forbiddenSubstrings) {
            assertFalse(body.contains(forbidden), "Unexpected cross-field token '" + forbidden + "' in " + url + " response: " + body);
        }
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

    private void seedFarm(String farmId, String name, String ownerUid) {
        Farm farm = new Farm();
        farm.setFarmId(farmId);
        farm.setName(name);
        farm.setOwnerUid(ownerUid);
        farm.setOwnerSafeUid(KeyEncoder.encodeUid(ownerUid));
        farm.setStatus(FarmStatus.ACTIVE);
        farm.setVisibility(FarmVisibility.PRIVATE);
        farm.setDistrict("Bogura");
        farm.setDivision("Rajshahi");
        farm.setTotalAreaHectares(10.0);
        farmRepository.save(farm);

        membershipRepository.saveMembership(new FarmMembership(
                KeyEncoder.membershipDocId(farmId, ownerUid), farmId, ownerUid, FarmRole.OWNER, MembershipStatus.ACTIVE));
    }

    private void seedField(String farmId, String fieldId, String localId, String name, CropType crop) {
        Field field = new Field(fieldId, localId, farmId, name, 2.5);
        field.setCropType(crop);
        field.setSoilType(SoilType.LOAMY);
        field.setIrrigationType(IrrigationType.DRIP);
        field.setStatus(FieldStatus.ACTIVE);
        fieldRepository.save(field);
    }
}
