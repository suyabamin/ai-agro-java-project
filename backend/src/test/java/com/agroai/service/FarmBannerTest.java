package com.agroai.service;

import com.agroai.config.FirebaseConfig;
import com.agroai.dto.FarmResponseDTO;
import com.agroai.exception.FarmNotFoundException;
import com.agroai.exception.InvalidStateTransitionException;
import com.agroai.exception.MonitoringServiceUnavailableException;
import com.agroai.exception.UnauthorizedResourceAccessException;
import com.agroai.model.Farm;
import com.agroai.model.FarmMembership;
import com.agroai.model.FarmRole;
import com.agroai.model.FarmStatus;
import com.agroai.model.FarmVisibility;
import com.agroai.model.MembershipStatus;
import com.agroai.model.PublicFarmProjection;
import com.agroai.monitoring.ImageStorage;
import com.agroai.monitoring.LocalDevelopmentImageStorage;
import com.agroai.monitoring.StorageKeyValidator;
import com.agroai.repository.FarmMembershipRepository;
import com.agroai.repository.FarmRepository;
import com.agroai.security.FirebaseUserDetails;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.mock.web.MockMultipartFile;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class FarmBannerTest {

    @TempDir
    Path tempDir;

    private FarmRepository farmRepo;
    private FarmMembershipRepository memberRepo;
    private PublicFarmProjectionService projectionService;
    private FirebaseConfig firebaseConfig;
    private FarmService farmService;
    private LocalDevelopmentImageStorage storage;

    private static final String FARM_ID = "farm-test-banner-01";
    private static final String OWNER_UID = "owner-uid-1";
    private static final String OTHER_UID = "other-uid-2";

    @BeforeEach
    void setUp() throws IOException {
        farmRepo = mock(FarmRepository.class);
        memberRepo = mock(FarmMembershipRepository.class);
        projectionService = mock(PublicFarmProjectionService.class);
        firebaseConfig = mock(FirebaseConfig.class);
        when(firebaseConfig.isInitialized()).thenReturn(false);

        storage = new LocalDevelopmentImageStorage(tempDir.toString());

        farmService = new FarmService(farmRepo, memberRepo, projectionService, firebaseConfig, null);
        farmService.setStorageProvider(providerOf(storage));
    }

    private static byte[] validPngBytes() throws IOException {
        BufferedImage img = new BufferedImage(100, 100, BufferedImage.TYPE_INT_RGB);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(img, "png", out);
        return out.toByteArray();
    }

    private static ObjectProvider<ImageStorage> providerOf(ImageStorage s) {
        @SuppressWarnings("unchecked")
        ObjectProvider<ImageStorage> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(s);
        return provider;
    }

    private static FirebaseUserDetails user(String uid) {
        return new FirebaseUserDetails(uid, uid + "@example.com", "User " + uid, true, Map.of());
    }

    private static FarmMembership activeMembership(String farmId, String uid, FarmRole role) {
        FarmMembership m = new FarmMembership("mid-" + uid, farmId, uid, role, MembershipStatus.ACTIVE);
        m.setCreatedByUid(uid);
        return m;
    }

    private static Farm activeFarm(String farmId, String ownerUid, FarmVisibility visibility) {
        Farm farm = new Farm(farmId, "Test Farm", ownerUid, ownerUid,
                "Dhaka", "Dhaka", 5.0, visibility);
        farm.setStatus(FarmStatus.ACTIVE);
        return farm;
    }

    // ─── Upload ───────────────────────────────────────────────────────────

    @Test
    void ownerCanUploadBannerToActiveFarm() throws Exception {
        Farm farm = activeFarm(FARM_ID, OWNER_UID, FarmVisibility.PRIVATE);
        when(farmRepo.findById(FARM_ID)).thenReturn(Optional.of(farm));
        when(memberRepo.findMembership(FARM_ID, OWNER_UID))
                .thenReturn(Optional.of(activeMembership(FARM_ID, OWNER_UID, FarmRole.OWNER)));

        MockMultipartFile file = new MockMultipartFile("file", "banner.png", "image/png", validPngBytes());
        FarmResponseDTO result = farmService.uploadBanner(FARM_ID, user(OWNER_UID), file);

        assertTrue(result.hasBanner(), "hasBanner must be true after upload");
        String storedKey = farm.getBannerStorageKey();
        assertNotNull(storedKey);
        assertTrue(StorageKeyValidator.belongsToNamespace(storedKey, StorageKeyValidator.NAMESPACE_FARM_BANNERS));
        assertTrue(storage.get(storedKey).isPresent(), "Object must be in storage");
    }

    @Test
    void ownerCanReplaceBannerAndOldObjectIsDeleted() throws Exception {
        Farm farm = activeFarm(FARM_ID, OWNER_UID, FarmVisibility.PRIVATE);
        // Prime farm with an existing banner
        String oldKey = StorageKeyValidator.generateKey(StorageKeyValidator.NAMESPACE_FARM_BANNERS, "png");
        storage.put(oldKey, validPngBytes());
        farm.setBannerStorageKey(oldKey);
        farm.setBannerContentType("image/png");

        when(farmRepo.findById(FARM_ID)).thenReturn(Optional.of(farm));
        when(memberRepo.findMembership(FARM_ID, OWNER_UID))
                .thenReturn(Optional.of(activeMembership(FARM_ID, OWNER_UID, FarmRole.OWNER)));

        MockMultipartFile newFile = new MockMultipartFile("file", "new.png", "image/png", validPngBytes());
        FarmResponseDTO result = farmService.uploadBanner(FARM_ID, user(OWNER_UID), newFile);

        assertTrue(result.hasBanner());
        String newKey = farm.getBannerStorageKey();
        assertNotEquals(oldKey, newKey, "Key must rotate on replace");
        assertTrue(storage.get(newKey).isPresent(), "New object must exist");
        assertTrue(storage.get(oldKey).isEmpty(), "Old object must be deleted after safe replace");
    }

    @Test
    void nonOwnerCannotUploadBanner() throws Exception {
        when(memberRepo.findMembership(FARM_ID, OTHER_UID))
                .thenReturn(Optional.of(activeMembership(FARM_ID, OTHER_UID, FarmRole.MANAGER)));

        MockMultipartFile file = new MockMultipartFile("file", "banner.png", "image/png", validPngBytes());
        assertThrows(UnauthorizedResourceAccessException.class,
                () -> farmService.uploadBanner(FARM_ID, user(OTHER_UID), file));
    }

    @Test
    void cannotUploadBannerToArchivedFarm() throws Exception {
        Farm farm = activeFarm(FARM_ID, OWNER_UID, FarmVisibility.PRIVATE);
        farm.setStatus(FarmStatus.ARCHIVED);

        when(farmRepo.findById(FARM_ID)).thenReturn(Optional.of(farm));
        when(memberRepo.findMembership(FARM_ID, OWNER_UID))
                .thenReturn(Optional.of(activeMembership(FARM_ID, OWNER_UID, FarmRole.OWNER)));

        MockMultipartFile file = new MockMultipartFile("file", "banner.png", "image/png", validPngBytes());
        assertThrows(InvalidStateTransitionException.class,
                () -> farmService.uploadBanner(FARM_ID, user(OWNER_UID), file));
    }

    @Test
    void metadataPersistenceFailureCleansUpNewObject() throws Exception {
        Farm farm = activeFarm(FARM_ID, OWNER_UID, FarmVisibility.PRIVATE);
        when(farmRepo.findById(FARM_ID)).thenReturn(Optional.of(farm));
        when(memberRepo.findMembership(FARM_ID, OWNER_UID))
                .thenReturn(Optional.of(activeMembership(FARM_ID, OWNER_UID, FarmRole.OWNER)));
        doThrow(new RuntimeException("Firestore write failed"))
                .when(farmRepo).save(any(Farm.class));

        MockMultipartFile file = new MockMultipartFile("file", "banner.png", "image/png", validPngBytes());
        assertThrows(Exception.class, () -> farmService.uploadBanner(FARM_ID, user(OWNER_UID), file));

        // The new storage object must have been rolled back after the failed repo save.
        // Since we can't observe the rolled-back key directly, verify that no banner-namespace
        // objects are left in storage (storage starts empty for this farm).
        long bannerObjectCount = Files.walk(tempDir)
                .filter(Files::isRegularFile)
                .count();
        assertEquals(0L, bannerObjectCount, "All storage objects must be cleaned up after metadata write failure");
    }

    // ─── Private delivery ─────────────────────────────────────────────────

    @Test
    void activeMemberCanRetrieveBanner() throws Exception {
        Farm farm = activeFarm(FARM_ID, OWNER_UID, FarmVisibility.PRIVATE);
        String key = StorageKeyValidator.generateKey(StorageKeyValidator.NAMESPACE_FARM_BANNERS, "png");
        storage.put(key, validPngBytes());
        farm.setBannerStorageKey(key);
        farm.setBannerContentType("image/png");

        when(farmRepo.findById(FARM_ID)).thenReturn(Optional.of(farm));
        when(memberRepo.findMembership(FARM_ID, OWNER_UID))
                .thenReturn(Optional.of(activeMembership(FARM_ID, OWNER_UID, FarmRole.OWNER)));

        ImageStorage.StoredImage image = farmService.getFarmBanner(FARM_ID, user(OWNER_UID));
        assertEquals("image/png", image.contentType());
        assertTrue(image.content().length > 0);
    }

    @Test
    void nonMemberIsRejectedForPrivateBanner() {
        when(memberRepo.findMembership(FARM_ID, OTHER_UID)).thenReturn(Optional.empty());

        assertThrows(UnauthorizedResourceAccessException.class,
                () -> farmService.getFarmBanner(FARM_ID, user(OTHER_UID)));
    }

    @Test
    void missingBannerReturns404() {
        Farm farm = activeFarm(FARM_ID, OWNER_UID, FarmVisibility.PRIVATE);
        // No banner key set

        when(farmRepo.findById(FARM_ID)).thenReturn(Optional.of(farm));
        when(memberRepo.findMembership(FARM_ID, OWNER_UID))
                .thenReturn(Optional.of(activeMembership(FARM_ID, OWNER_UID, FarmRole.OWNER)));

        assertThrows(FarmNotFoundException.class,
                () -> farmService.getFarmBanner(FARM_ID, user(OWNER_UID)));
    }

    // ─── Public delivery ──────────────────────────────────────────────────

    @Test
    void publicActiveFarmBannerIsAccessibleWithoutAuth() throws Exception {
        PublicFarmProjection projection = new PublicFarmProjection();
        projection.setFarmId(FARM_ID);
        projection.setStatus("ACTIVE");
        projection.setVisibility("PUBLIC");
        String key = StorageKeyValidator.generateKey(StorageKeyValidator.NAMESPACE_FARM_BANNERS, "png");
        storage.put(key, validPngBytes());
        projection.setBannerStorageKey(key);
        projection.setBannerContentType("image/png");

        when(farmRepo.findPublicProjection(FARM_ID)).thenReturn(Optional.of(projection));

        ImageStorage.StoredImage image = farmService.getPublicFarmBanner(FARM_ID);
        assertEquals("image/png", image.contentType());
        assertTrue(image.content().length > 0);
    }

    @Test
    void privateOrInactiveFarmBannerNotExposedPublicly() {
        PublicFarmProjection privateFarm = new PublicFarmProjection();
        privateFarm.setFarmId(FARM_ID);
        privateFarm.setStatus("ACTIVE");
        privateFarm.setVisibility("PRIVATE");

        when(farmRepo.findPublicProjection(FARM_ID)).thenReturn(Optional.of(privateFarm));

        assertThrows(FarmNotFoundException.class, () -> farmService.getPublicFarmBanner(FARM_ID));
    }

    @Test
    void noStorageProviderThrowsServiceUnavailable() {
        FarmService noStorageService = new FarmService(farmRepo, memberRepo, projectionService, firebaseConfig, null);
        // No storage provider set

        Farm farm = activeFarm(FARM_ID, OWNER_UID, FarmVisibility.PRIVATE);
        when(farmRepo.findById(FARM_ID)).thenReturn(Optional.of(farm));
        when(memberRepo.findMembership(FARM_ID, OWNER_UID))
                .thenReturn(Optional.of(activeMembership(FARM_ID, OWNER_UID, FarmRole.OWNER)));

        MockMultipartFile file;
        try {
            file = new MockMultipartFile("file", "banner.png", "image/png", validPngBytes());
        } catch (IOException e) {
            throw new RuntimeException(e);
        }
        assertThrows(MonitoringServiceUnavailableException.class,
                () -> noStorageService.uploadBanner(FARM_ID, user(OWNER_UID), file));
    }
}
