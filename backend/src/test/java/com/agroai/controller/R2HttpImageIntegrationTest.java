package com.agroai.controller;

import com.agroai.dto.CreateFarmRequest;
import com.agroai.dto.InitializeProfileRequest;
import com.agroai.dto.UpdateFarmVisibilityRequest;
import com.agroai.model.AssignmentStatus;
import com.agroai.model.CropType;
import com.agroai.model.FarmRole;
import com.agroai.model.FarmVisibility;
import com.agroai.model.Field;
import com.agroai.model.FieldAssignment;
import com.agroai.model.FieldStatus;
import com.agroai.model.IrrigationType;
import com.agroai.model.SoilType;
import com.agroai.monitoring.ImageStorage;
import com.agroai.monitoring.MonitoringActivity;
import com.agroai.monitoring.R2ImageStorage;
import com.agroai.repository.FieldAssignmentRepository;
import com.agroai.repository.FieldMonitoringRepository;
import com.agroai.repository.FieldRepository;
import com.agroai.repository.UserRepository;
import com.agroai.security.FirebaseTokenVerifier;
import com.agroai.security.FirebaseUserDetails;
import com.agroai.service.FarmService;
import com.agroai.util.KeyEncoder;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@DisplayName("R2 HTTP Image Integration Tests across Profile, Banner, and Disease Namespaces")
class R2HttpImageIntegrationTest {

    private static final String BUCKET = "agroai-private-media";
    private static final String BUCKET_PREFIX = "/" + BUCKET + "/";

    private static HttpServer s3Server;
    private static final ConcurrentHashMap<String, StoredS3Object> s3Objects = new ConcurrentHashMap<>();
    private static final List<String> s3Operations = new CopyOnWriteArrayList<>();

    private record StoredS3Object(byte[] bytes, String contentType) {}

    private static synchronized int ensureS3ServerStarted() {
        if (s3Server != null) {
            return s3Server.getAddress().getPort();
        }
        try {
            s3Server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            s3Server.createContext("/", exchange -> {
                String method = exchange.getRequestMethod();
                String path = exchange.getRequestURI().getPath();
                if (!path.startsWith(BUCKET_PREFIX)) {
                    exchange.sendResponseHeaders(404, -1);
                    exchange.close();
                    return;
                }
                String key = path.substring(BUCKET_PREFIX.length());
                s3Operations.add(method + " " + key);

                switch (method) {
                    case "PUT" -> {
                        String encoding = exchange.getRequestHeaders().getFirst("Content-encoding");
                        String sha = exchange.getRequestHeaders().getFirst("X-amz-content-sha256");
                        if ("aws-chunked".equalsIgnoreCase(encoding)
                                || (sha != null && sha.contains("STREAMING-AWS4-HMAC-SHA256-PAYLOAD"))) {
                            byte[] err = "<Error><Code>AccessDenied</Code><Message>Chunked encoding rejected</Message></Error>"
                                    .getBytes(StandardCharsets.UTF_8);
                            exchange.sendResponseHeaders(403, err.length);
                            exchange.getResponseBody().write(err);
                            exchange.close();
                            return;
                        }
                        byte[] body = exchange.getRequestBody().readAllBytes();
                        String ct = exchange.getRequestHeaders().getFirst("Content-type");
                        s3Objects.put(key, new StoredS3Object(body, ct != null ? ct : "application/octet-stream"));
                        exchange.sendResponseHeaders(200, -1);
                        exchange.close();
                    }
                    case "GET" -> {
                        StoredS3Object obj = s3Objects.get(key);
                        if (obj == null) {
                            byte[] err = "<Error><Code>NoSuchKey</Code><Message>The specified key does not exist.</Message></Error>"
                                    .getBytes(StandardCharsets.UTF_8);
                            exchange.getResponseHeaders().add("Content-Type", "application/xml");
                            exchange.sendResponseHeaders(404, err.length);
                            exchange.getResponseBody().write(err);
                            exchange.close();
                            return;
                        }
                        exchange.getResponseHeaders().add("Content-Type", obj.contentType());
                        exchange.sendResponseHeaders(200, obj.bytes().length);
                        exchange.getResponseBody().write(obj.bytes());
                        exchange.close();
                    }
                    case "DELETE" -> {
                        s3Objects.remove(key);
                        exchange.sendResponseHeaders(204, -1);
                        exchange.close();
                    }
                    default -> {
                        exchange.sendResponseHeaders(405, -1);
                        exchange.close();
                    }
                }
            });
            s3Server.start();
            return s3Server.getAddress().getPort();
        } catch (IOException e) {
            throw new IllegalStateException("Failed to start local S3 HTTP test server", e);
        }
    }

    @DynamicPropertySource
    static void configureR2Properties(DynamicPropertyRegistry registry) {
        int port = ensureS3ServerStarted();
        registry.add("agroai.storage.provider", () -> "r2");
        registry.add("agroai.storage.r2.endpoint", () -> "http://127.0.0.1:" + port);
        registry.add("agroai.storage.r2.private-bucket", () -> BUCKET);
        registry.add("agroai.storage.r2.access-key-id", () -> "test-r2-ak");
        registry.add("agroai.storage.r2.secret-access-key", () -> "test-r2-sk");
    }

    @AfterAll
    static void stopS3Server() {
        if (s3Server != null) {
            s3Server.stop(0);
            s3Server = null;
        }
    }

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Autowired
    private ImageStorage imageStorage;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private FarmService farmService;

    @Autowired
    private FieldRepository fieldRepository;

    @Autowired
    private FieldAssignmentRepository assignmentRepository;

    @Autowired
    private FieldMonitoringRepository monitoringRepository;

    @MockBean
    private FirebaseTokenVerifier tokenVerifier;

    private static final String OWNER_UID = "r2-owner-uid";
    private static final String OWNER_TOKEN = "r2.owner.token";
    private static final String FARMER_UID = "r2-farmer-uid";
    private static final String FARMER_TOKEN = "r2.farmer.token";
    private static final String OUTSIDER_UID = "r2-outsider-uid";
    private static final String OUTSIDER_TOKEN = "r2.outsider.token";

    private FirebaseUserDetails ownerDetails;

    @BeforeEach
    void setUp() {
        s3Objects.clear();
        s3Operations.clear();
        userRepository.clearAllForTesting();

        ownerDetails = new FirebaseUserDetails(OWNER_UID, "owner@r2.test", "R2 Owner", true, Map.of());
        FirebaseUserDetails farmerDetails = new FirebaseUserDetails(FARMER_UID, "farmer@r2.test", "R2 Farmer", true, Map.of());
        FirebaseUserDetails outsiderDetails = new FirebaseUserDetails(OUTSIDER_UID, "outsider@r2.test", "R2 Outsider", true, Map.of());

        stubToken(OWNER_TOKEN, ownerDetails);
        stubToken(FARMER_TOKEN, farmerDetails);
        stubToken(OUTSIDER_TOKEN, outsiderDetails);

        userRepository.initializeProfile(OWNER_UID, "owner@r2.test", new InitializeProfileRequest("R2 Owner", null, null, "en"));
        userRepository.initializeProfile(FARMER_UID, "farmer@r2.test", new InitializeProfileRequest("R2 Farmer", null, null, "en"));
        userRepository.initializeProfile(OUTSIDER_UID, "outsider@r2.test", new InitializeProfileRequest("R2 Outsider", null, null, "en"));
    }

    private void stubToken(String token, FirebaseUserDetails details) {
        when(tokenVerifier.verifyToken(eq(token))).thenReturn(details);
        when(tokenVerifier.verifyToken(eq(token), eq(false))).thenReturn(details);
        when(tokenVerifier.verifyToken(eq(token), eq(true))).thenReturn(details);
    }

    private static byte[] validPngBytes(int width, int height) throws IOException {
        BufferedImage img = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(img, "png", out);
        return out.toByteArray();
    }

    @Test
    @DisplayName("Spring wires R2ImageStorage and rejects unauthenticated image requests with 401")
    void selectsR2ProviderAndRejectsUnauthenticatedRequests() throws Exception {
        assertThat(imageStorage).isInstanceOf(R2ImageStorage.class);

        mockMvc.perform(get("/api/v1/users/" + OWNER_UID + "/profile-image"))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/v1/farms/farm-x/banner"))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/v1/farms/farm-x/fields/f1/monitoring/images/img-1/content"))
                .andExpect(status().isUnauthorized());
    }

    @Test
    @DisplayName("Profile image namespace uploads, retrieves, and cleans up old object on replacement via R2 HTTP")
    void profileImageUploadRetrieveAndReplaceThroughR2() throws Exception {
        byte[] firstPng = validPngBytes(64, 64);
        byte[] secondPng = validPngBytes(96, 96);

        MvcResult upload1 = mockMvc.perform(multipart("/api/v1/users/me/profile-image")
                        .file(new MockMultipartFile("file", "avatar1.png", "image/png", firstPng))
                        .header("Authorization", "Bearer " + OWNER_TOKEN))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.hasProfileImage").value(true))
                .andExpect(jsonPath("$.data.profileImageStorageKey").doesNotExist())
                .andReturn();

        assertThat(s3Objects.keySet()).hasSize(1);
        String firstKey = s3Objects.keySet().iterator().next();
        assertThat(firstKey).startsWith("profile-images/");
        assertThat(s3Objects.get(firstKey).contentType()).isEqualTo("image/png");

        mockMvc.perform(get("/api/v1/users/" + OWNER_UID + "/profile-image")
                        .header("Authorization", "Bearer " + FARMER_TOKEN))
                .andExpect(status().isOk())
                .andExpect(content().contentType("image/png"))
                .andExpect(content().bytes(s3Objects.get(firstKey).bytes()));

        mockMvc.perform(multipart("/api/v1/users/me/profile-image")
                        .file(new MockMultipartFile("file", "avatar2.png", "image/png", secondPng))
                        .header("Authorization", "Bearer " + OWNER_TOKEN))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.hasProfileImage").value(true));

        assertThat(s3Objects).doesNotContainKey(firstKey);
        assertThat(s3Objects.keySet()).hasSize(1);
        String secondKey = s3Objects.keySet().iterator().next();
        assertThat(secondKey).startsWith("profile-images/").isNotEqualTo(firstKey);
        assertThat(s3Operations).contains("DELETE " + firstKey);
        assertThat(upload1.getResponse().getContentAsString()).doesNotContain("profile-images/");
    }

    @Test
    @DisplayName("Farm banner namespace enforces owner/member/public boundaries and deletes replaced R2 objects")
    void farmBannerLifecycleAndAuthorizationThroughR2() throws Exception {
        var farm = farmService.registerFarm(ownerDetails, new CreateFarmRequest(
                null, "R2 Banner Farm", "Banner test", "Dhaka", "Dhaka", null, 8.0, FarmVisibility.PRIVATE
        ));
        String farmId = farm.farmId();

        byte[] banner1 = validPngBytes(120, 100);
        byte[] banner2 = validPngBytes(140, 120);

        // Outsider cannot upload banner
        mockMvc.perform(multipart("/api/v1/farms/" + farmId + "/banner")
                        .file(new MockMultipartFile("file", "banner.png", "image/png", banner1))
                        .header("Authorization", "Bearer " + OUTSIDER_TOKEN))
                .andExpect(status().isForbidden());

        // Owner uploads banner
        MvcResult uploadRes = mockMvc.perform(multipart("/api/v1/farms/" + farmId + "/banner")
                        .file(new MockMultipartFile("file", "banner.png", "image/png", banner1))
                        .header("Authorization", "Bearer " + OWNER_TOKEN))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.hasBanner").value(true))
                .andExpect(jsonPath("$.data.bannerStorageKey").doesNotExist())
                .andReturn();

        assertThat(uploadRes.getResponse().getContentAsString()).doesNotContain("farm-banners/");
        assertThat(s3Objects.keySet()).hasSize(1);
        String firstBannerKey = s3Objects.keySet().iterator().next();
        assertThat(firstBannerKey).startsWith("farm-banners/");

        // Member retrieves private banner; outsider rejected; public endpoint denies private farm
        mockMvc.perform(get("/api/v1/farms/" + farmId + "/banner")
                        .header("Authorization", "Bearer " + OWNER_TOKEN))
                .andExpect(status().isOk())
                .andExpect(content().contentType("image/png"))
                .andExpect(content().bytes(s3Objects.get(firstBannerKey).bytes()));

        mockMvc.perform(get("/api/v1/farms/" + farmId + "/banner")
                        .header("Authorization", "Bearer " + OUTSIDER_TOKEN))
                .andExpect(status().isForbidden());

        mockMvc.perform(get("/api/v1/public/farms/" + farmId + "/banner"))
                .andExpect(status().isNotFound());

        // Switch farm to PUBLIC and verify public delivery
        UpdateFarmVisibilityRequest makePublic = new UpdateFarmVisibilityRequest(FarmVisibility.PUBLIC, 2);
        mockMvc.perform(patch("/api/v1/farms/" + farmId + "/visibility")
                        .header("Authorization", "Bearer " + OWNER_TOKEN)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(makePublic)))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/v1/public/farms/" + farmId + "/banner"))
                .andExpect(status().isOk())
                .andExpect(content().contentType("image/png"))
                .andExpect(content().bytes(s3Objects.get(firstBannerKey).bytes()));

        // Replace banner and verify old R2 object deleted
        mockMvc.perform(multipart("/api/v1/farms/" + farmId + "/banner")
                        .file(new MockMultipartFile("file", "banner2.png", "image/png", banner2))
                        .header("Authorization", "Bearer " + OWNER_TOKEN))
                .andExpect(status().isOk());

        assertThat(s3Objects).doesNotContainKey(firstBannerKey);
        assertThat(s3Operations).contains("DELETE " + firstBannerKey);
    }

    @Test
    @DisplayName("Disease/crop image namespace enforces auth, retrieves bytes via R2, and protects analysis-linked images")
    void diseaseImageUploadRetrievalProtectionAndCleanupThroughR2() throws Exception {
        var farm = farmService.registerFarm(ownerDetails, new CreateFarmRequest(
                null, "R2 Crop Farm", "Crop image test", "Gazipur", "Dhaka", null, 10.0, FarmVisibility.PRIVATE
        ));
        String farmId = farm.farmId();
        String localFieldId = "r2-field-1";
        String canonicalFieldId = farmId + "--" + localFieldId;

        Field field = new Field(canonicalFieldId, localFieldId, farmId, "North Paddy", 4.0);
        field.setStatus(FieldStatus.ACTIVE);
        field.setCropType(CropType.RICE);
        field.setSoilType(SoilType.CLAY);
        field.setIrrigationType(IrrigationType.DRIP);
        fieldRepository.save(field);

        FieldAssignment assignment = new FieldAssignment(canonicalFieldId, FARMER_UID, List.of("READ", "WRITE_LOGS"));
        assignment.setAssignmentId(KeyEncoder.assignmentDocId(canonicalFieldId, FARMER_UID));
        assignment.setFarmId(farmId);
        assignment.setStatus(AssignmentStatus.ACTIVE);
        assignmentRepository.save(assignment);

        // 1. Assigned farmer uploads unlinked image
        MvcResult unlinkedUpload = mockMvc.perform(multipart("/api/v1/farms/" + farmId + "/fields/" + canonicalFieldId + "/monitoring/images")
                        .file(new MockMultipartFile("file", "leaf-unlinked.png", "image/png", validPngBytes(100, 100)))
                        .param("category", "LEAF")
                        .header("Authorization", "Bearer " + FARMER_TOKEN)
                        .header("Idempotency-Key", "r2-http-unlinked-1"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.storageKey").doesNotExist())
                .andReturn();

        JsonNode unlinkedJson = objectMapper.readTree(unlinkedUpload.getResponse().getContentAsString()).get("data");
        String unlinkedImageId = unlinkedJson.get("imageId").asText();
        assertThat(s3Objects.keySet()).hasSize(1);
        String unlinkedKey = s3Objects.keySet().iterator().next();
        assertThat(unlinkedKey).startsWith("crop-images/");

        // Owner reads content; outsider rejected with 403
        mockMvc.perform(get("/api/v1/farms/" + farmId + "/fields/" + canonicalFieldId + "/monitoring/images/" + unlinkedImageId + "/content")
                        .header("Authorization", "Bearer " + OWNER_TOKEN))
                .andExpect(status().isOk())
                .andExpect(content().contentType("image/png"))
                .andExpect(content().bytes(s3Objects.get(unlinkedKey).bytes()));

        mockMvc.perform(get("/api/v1/farms/" + farmId + "/fields/" + canonicalFieldId + "/monitoring/images/" + unlinkedImageId + "/content")
                        .header("Authorization", "Bearer " + OUTSIDER_TOKEN))
                .andExpect(status().isForbidden());

        // Owner deletes unlinked image -> R2 object deleted
        mockMvc.perform(delete("/api/v1/farms/" + farmId + "/fields/" + canonicalFieldId + "/monitoring/images/" + unlinkedImageId)
                        .header("Authorization", "Bearer " + OWNER_TOKEN))
                .andExpect(status().isOk());

        assertThat(s3Objects).doesNotContainKey(unlinkedKey);
        assertThat(s3Operations).contains("DELETE " + unlinkedKey);

        // 2. Upload second image linked to disease analysis -> deletion rejected with 409 and R2 object preserved
        MvcResult linkedUpload = mockMvc.perform(multipart("/api/v1/farms/" + farmId + "/fields/" + canonicalFieldId + "/monitoring/images")
                        .file(new MockMultipartFile("file", "leaf-linked.png", "image/png", validPngBytes(110, 110)))
                        .param("category", "LEAF")
                        .header("Authorization", "Bearer " + FARMER_TOKEN)
                        .header("Idempotency-Key", "r2-http-linked-1"))
                .andExpect(status().isCreated())
                .andReturn();

        String linkedImageId = objectMapper.readTree(linkedUpload.getResponse().getContentAsString())
                .get("data").get("imageId").asText();
        String linkedKey = s3Objects.keySet().iterator().next();
        assertThat(linkedKey).startsWith("crop-images/");

        monitoringRepository.createWithActivity("ai_analysis_results", "analysis-r2-lock-1",
                Map.of(
                        "analysisId", "analysis-r2-lock-1",
                        "farmId", farmId,
                        "fieldId", canonicalFieldId,
                        "analysisType", "DISEASE_DETECTION",
                        "imageId", linkedImageId,
                        "imageStorageKey", linkedKey,
                        "createdAtEpochMs", System.currentTimeMillis()
                ),
                MonitoringActivity.create(farmId, canonicalFieldId, FARMER_UID, "DISEASE_ANALYZED", "ANALYSIS", "analysis-r2-lock-1", "Disease analyzed"));

        mockMvc.perform(delete("/api/v1/farms/" + farmId + "/fields/" + canonicalFieldId + "/monitoring/images/" + linkedImageId)
                        .header("Authorization", "Bearer " + OWNER_TOKEN))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Cannot delete an image that is referenced by a disease analysis record"));

        assertThat(s3Objects).containsKey(linkedKey);
    }
}
