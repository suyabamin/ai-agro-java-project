package com.agroai.service;

import com.agroai.dto.InitializeProfileRequest;
import com.agroai.dto.UserProfileDTO;
import com.agroai.exception.AccountSuspendedException;
import com.agroai.exception.ProfileNotFoundException;
import com.agroai.exception.UnauthorizedResourceAccessException;
import com.agroai.model.AccountStatus;
import com.agroai.model.UserProfile;
import com.agroai.monitoring.ImageStorage;
import com.agroai.monitoring.LocalDevelopmentImageStorage;
import com.agroai.monitoring.StorageKeyValidator;
import com.agroai.repository.FarmMembershipRepository;
import com.agroai.repository.UserRepository;
import com.agroai.security.FirebaseUserDetails;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.mock.web.MockMultipartFile;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.*;

class UserProfileImageTest {

    @TempDir
    Path tempDir;

    private static byte[] validPngBytes() throws IOException {
        BufferedImage img = new BufferedImage(80, 80, BufferedImage.TYPE_INT_RGB);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(img, "png", out);
        return out.toByteArray();
    }

    private static ObjectProvider<ImageStorage> providerOf(ImageStorage storage) {
        @SuppressWarnings("unchecked")
        ObjectProvider<ImageStorage> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(storage);
        return provider;
    }

    @Test
    void uploadsReplacesAndDeliversProfileImageSafely() throws Exception {
        LocalDevelopmentImageStorage storage = new LocalDevelopmentImageStorage(tempDir.toString());
        UserRepository userRepo = mock(UserRepository.class);
        FarmMembershipRepository memberRepo = mock(FarmMembershipRepository.class);
        FirebaseCustomClaimsService claims = mock(FirebaseCustomClaimsService.class);
        when(memberRepo.findActiveMembershipsByUser("u1")).thenReturn(List.of());

        UserProfile initial = new UserProfile("u1", "u1@example.com", "Farmer One");
        when(userRepo.findPrivateProfile("u1")).thenReturn(Optional.of(initial));

        String[] persistedKey = new String[1];
        when(userRepo.updateProfileImage(eq("u1"), anyString(), eq("image/png"))).thenAnswer(inv -> {
            String key = inv.getArgument(1);
            persistedKey[0] = key;
            initial.setProfileImageStorageKey(key);
            initial.setProfileImageContentType("image/png");
            initial.setProfileVersion(initial.getProfileVersion() + 1);
            return initial;
        });

        UserService service = new UserService(userRepo, memberRepo, claims);
        service.setStorageProvider(providerOf(storage));

        FirebaseUserDetails user = new FirebaseUserDetails("u1", "u1@example.com", "Farmer One", true, Map.of());
        MockMultipartFile file1 = new MockMultipartFile("file", "avatar.png", "image/png", validPngBytes());

        UserProfileDTO dto1 = service.uploadProfileImage(user, file1);
        assertTrue(dto1.isHasProfileImage());
        String firstKey = persistedKey[0];
        assertTrue(StorageKeyValidator.belongsToNamespace(firstKey, StorageKeyValidator.NAMESPACE_PROFILE_IMAGES));
        assertTrue(storage.get(firstKey).isPresent());

        // Replace with a second image and confirm old object is deleted
        MockMultipartFile file2 = new MockMultipartFile("file", "avatar2.png", "image/png", validPngBytes());
        UserProfileDTO dto2 = service.uploadProfileImage(user, file2);
        assertTrue(dto2.isHasProfileImage());
        String secondKey = persistedKey[0];
        assertNotEquals(firstKey, secondKey);
        assertTrue(storage.get(firstKey).isEmpty());
        assertTrue(storage.get(secondKey).isPresent());

        // Delivery for owner
        ImageStorage.StoredImage delivered = service.getProfileImage("u1", user);
        assertEquals("image/png", delivered.contentType());
        assertTrue(delivered.content().length > 0);
    }

    @Test
    void failedMetadataUpdateCleansUpNewObjectAndPreservesOldImage() throws Exception {
        LocalDevelopmentImageStorage storage = new LocalDevelopmentImageStorage(tempDir.toString());
        UserRepository userRepo = mock(UserRepository.class);
        FarmMembershipRepository memberRepo = mock(FarmMembershipRepository.class);
        FirebaseCustomClaimsService claims = mock(FirebaseCustomClaimsService.class);

        String oldKey = StorageKeyValidator.generateKey(StorageKeyValidator.NAMESPACE_PROFILE_IMAGES, "png");
        storage.put(oldKey, validPngBytes());

        UserProfile existing = new UserProfile("u1", "u1@example.com", "Farmer One");
        existing.setProfileImageStorageKey(oldKey);
        existing.setProfileImageContentType("image/png");

        when(userRepo.findPrivateProfile("u1")).thenReturn(Optional.of(existing));
        when(userRepo.updateProfileImage(eq("u1"), anyString(), anyString()))
                .thenThrow(new RuntimeException("Firestore write failed"));

        UserService service = new UserService(userRepo, memberRepo, claims);
        service.setStorageProvider(providerOf(storage));

        FirebaseUserDetails user = new FirebaseUserDetails("u1", "u1@example.com", "Farmer One", true, Map.of());
        MockMultipartFile file = new MockMultipartFile("file", "new.png", "image/png", validPngBytes());

        assertThrows(RuntimeException.class, () -> service.uploadProfileImage(user, file));
        // Old image must still exist
        assertTrue(storage.get(oldKey).isPresent());
    }

    @Test
    void rejectsUnauthenticatedAndSuspendedDeliveryAndMissingImages() throws Exception {
        LocalDevelopmentImageStorage storage = new LocalDevelopmentImageStorage(tempDir.toString());
        UserRepository userRepo = mock(UserRepository.class);
        FarmMembershipRepository memberRepo = mock(FarmMembershipRepository.class);
        FirebaseCustomClaimsService claims = mock(FirebaseCustomClaimsService.class);

        UserProfile suspended = new UserProfile("u2", "u2@example.com", "Suspended");
        suspended.setAccountStatus(AccountStatus.SUSPENDED);
        when(userRepo.findPrivateProfile("u2")).thenReturn(Optional.of(suspended));

        UserProfile noImage = new UserProfile("u3", "u3@example.com", "No Image");
        noImage.setProfileImageUrl("https://legacy.example/avatar.jpg");
        when(userRepo.findPrivateProfile("u3")).thenReturn(Optional.of(noImage));

        UserService service = new UserService(userRepo, memberRepo, claims);
        service.setStorageProvider(providerOf(storage));

        assertThrows(UnauthorizedResourceAccessException.class, () -> service.getProfileImage("u2", null));
        assertThrows(AccountSuspendedException.class,
                () -> service.getProfileImage("u2", new FirebaseUserDetails("u2", "u2@example.com", "Suspended", true, Map.of())));
        assertThrows(ProfileNotFoundException.class,
                () -> service.getProfileImage("u3", new FirebaseUserDetails("u3", "u3@example.com", "No Image", true, Map.of())));

        // Legacy profileImageUrl remains intact on DTO
        UserProfileDTO legacyDto = UserProfileDTO.fromEntity(noImage, true);
        assertEquals("https://legacy.example/avatar.jpg", legacyDto.getProfileImageUrl());
        assertFalse(legacyDto.isHasProfileImage());
    }
}
