package com.agroai.service;

import com.agroai.dto.InitializeProfileRequest;
import com.agroai.dto.PublicProfileDTO;
import com.agroai.dto.UpdateProfileRequest;
import com.agroai.dto.UserProfileDTO;
import com.agroai.exception.AccountSuspendedException;
import com.agroai.exception.EmailVerificationRequiredException;
import com.agroai.exception.MonitoringServiceUnavailableException;
import com.agroai.exception.ProfileNotFoundException;
import com.agroai.exception.UnauthorizedResourceAccessException;
import com.agroai.model.AccountStatus;
import com.agroai.model.FarmMembership;
import com.agroai.model.PublicProfile;
import com.agroai.model.UserProfile;
import com.agroai.monitoring.ImageStorage;
import com.agroai.monitoring.ImageValidationService;
import com.agroai.monitoring.StorageKeyValidator;
import com.agroai.repository.FarmMembershipRepository;
import com.agroai.repository.FieldAssignmentRepository;
import com.agroai.repository.UserRepository;
import com.agroai.security.FirebaseUserDetails;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;

import java.util.ArrayList;
import java.util.List;

@Service
public class UserService {

    private static final Logger log = LoggerFactory.getLogger(UserService.class);

    private final UserRepository userRepository;
    private final FarmMembershipRepository farmMembershipRepository;
    private final FirebaseCustomClaimsService customClaimsService;
    private FieldAssignmentRepository fieldAssignmentRepository;
    private ObjectProvider<ImageStorage> storageProvider;

    public UserService(UserRepository userRepository,
                       FarmMembershipRepository farmMembershipRepository,
                       FirebaseCustomClaimsService customClaimsService) {
        this.userRepository = userRepository;
        this.farmMembershipRepository = farmMembershipRepository;
        this.customClaimsService = customClaimsService;
    }

    @Autowired(required = false)
    public void setFieldAssignmentRepository(FieldAssignmentRepository fieldAssignmentRepository) {
        this.fieldAssignmentRepository = fieldAssignmentRepository;
    }

    @Autowired(required = false)
    public void setStorageProvider(ObjectProvider<ImageStorage> storageProvider) {
        this.storageProvider = storageProvider;
    }

    /**
     * Strictly read-only profile fetch. Never silently writes or reconciles.
     * Allowed for unverified users so they can inspect their profile and verification status.
     */
    public UserProfileDTO getMyProfile(FirebaseUserDetails userDetails) {
        String uid = userDetails.getUid();
        UserProfile profile = userRepository.findPrivateProfile(uid)
                .orElseThrow(() -> new ProfileNotFoundException(uid, true));

        if (profile.getAccountStatus() == AccountStatus.SUSPENDED) {
            throw new AccountSuspendedException();
        }

        UserProfileDTO dto = UserProfileDTO.fromEntity(profile, userDetails.isEmailVerified());
        attachContextualRoles(dto, uid);
        return dto;
    }

    /**
     * Idempotent profile initialization. Derives UID and email exclusively from verified token claims.
     * Automatically provisions the canonical safeUid custom claim.
     */
    public UserProfileDTO initializeMyProfile(FirebaseUserDetails userDetails, InitializeProfileRequest request) {
        String uid = userDetails.getUid();
        String email = userDetails.getEmail();

        log.info("Initializing profile for verified UID: {}", uid);
        UserProfile profile = userRepository.initializeProfile(uid, email, request);

        if (profile.getAccountStatus() == AccountStatus.SUSPENDED) {
            throw new AccountSuspendedException();
        }

        // Provision trusted custom claim safeUid
        customClaimsService.syncSafeUidClaim(uid);

        UserProfileDTO dto = UserProfileDTO.fromEntity(profile, userDetails.isEmailVerified());
        attachContextualRoles(dto, uid);
        return dto;
    }

    /**
     * Concurrency-safe profile update requiring expectedVersion.
     * Enforces email verification on mutating profile updates.
     */
    public UserProfileDTO updateMyProfile(FirebaseUserDetails userDetails, UpdateProfileRequest request) {
        if (!userDetails.isEmailVerified()) {
            throw new EmailVerificationRequiredException(
                    "Email verification is required before updating profile details. Please verify your email address.");
        }

        String uid = userDetails.getUid();
        UserProfile profile = userRepository.findPrivateProfile(uid)
                .orElseThrow(() -> new ProfileNotFoundException(uid, true));

        if (profile.getAccountStatus() == AccountStatus.SUSPENDED) {
            throw new AccountSuspendedException();
        }

        UserProfile updated = userRepository.updateProfile(uid, request);
        UserProfileDTO dto = UserProfileDTO.fromEntity(updated, userDetails.isEmailVerified());
        attachContextualRoles(dto, uid);
        return dto;
    }

    /**
     * Dedicated transactional reconciliation operation.
     * Enforces email verification and synchronizes safeUid custom claim.
     */
    public UserProfileDTO reconcileMyProfile(FirebaseUserDetails userDetails) {
        if (!userDetails.isEmailVerified()) {
            throw new EmailVerificationRequiredException(
                    "Email verification is required before reconciling profile projections. Please verify your email address.");
        }

        String uid = userDetails.getUid();
        UserProfile profile = userRepository.reconcileProfile(uid);

        // Ensure safeUid custom claim is synchronized
        customClaimsService.syncSafeUidClaim(uid);

        UserProfileDTO dto = UserProfileDTO.fromEntity(profile, userDetails.isEmailVerified());
        attachContextualRoles(dto, uid);
        return dto;
    }

    /**
     * Explicitly synchronizes custom user claims (safeUid) for the authenticated user.
     */
    public String syncClaims(FirebaseUserDetails userDetails) {
        return customClaimsService.syncSafeUidClaim(userDetails.getUid());
    }

    /**
     * Uploads or replaces the authenticated user's profile picture using safe replacement ordering:
     * validate -> store new object -> persist metadata -> delete old object.
     */
    public UserProfileDTO uploadProfileImage(FirebaseUserDetails userDetails, MultipartFile file) {
        if (userDetails == null || userDetails.getUid() == null || userDetails.getUid().isBlank()) {
            throw new UnauthorizedResourceAccessException("profile", "unknown", "Authentication is required");
        }
        String uid = userDetails.getUid();
        UserProfile existing = userRepository.findPrivateProfile(uid)
                .orElseThrow(() -> new ProfileNotFoundException(uid, true));
        if (existing.getAccountStatus() == AccountStatus.SUSPENDED) {
            throw new AccountSuspendedException();
        }
        ImageStorage storage = configuredStorage();
        ImageValidationService.ValidatedImage validated;
        try {
            validated = ImageValidationService.validateAndSanitize(file);
        } catch (IOException e) {
            throw new IllegalArgumentException("Image could not be safely decoded", e);
        }
        String newKey = StorageKeyValidator.generateKey(StorageKeyValidator.NAMESPACE_PROFILE_IMAGES, validated.extension());
        String oldKey = existing.getProfileImageStorageKey();
        try {
            storage.put(newKey, validated.sanitizedBytes());
        } catch (IOException e) {
            throw new MonitoringServiceUnavailableException("Failed to store profile image", e);
        }

        UserProfile updated;
        try {
            updated = userRepository.updateProfileImage(uid, newKey, validated.contentType());
        } catch (RuntimeException e) {
            try {
                storage.delete(newKey);
            } catch (IOException cleanupFailure) {
                e.addSuppressed(cleanupFailure);
            }
            throw e;
        }

        if (oldKey != null && !oldKey.isBlank() && !oldKey.equals(newKey)
                && StorageKeyValidator.belongsToNamespace(oldKey, StorageKeyValidator.NAMESPACE_PROFILE_IMAGES)) {
            try {
                storage.delete(oldKey);
            } catch (IOException cleanupFailure) {
                log.warn("Previous profile image cleanup failed for uid={}, key={}: {}", uid, oldKey, cleanupFailure.getMessage());
            }
        }

        UserProfileDTO dto = UserProfileDTO.fromEntity(updated, userDetails.isEmailVerified());
        attachContextualRoles(dto, uid);
        return dto;
    }

    /**
     * Retrieves profile image bytes for the authenticated user or another user's public profile.
     */
    public ImageStorage.StoredImage getProfileImage(String targetUid, FirebaseUserDetails requester) {
        if (requester == null || requester.getUid() == null || requester.getUid().isBlank()) {
            throw new UnauthorizedResourceAccessException("profile", targetUid, "Authentication is required");
        }
        String storageKey;
        if (requester.getUid().equals(targetUid)) {
            UserProfile profile = userRepository.findPrivateProfile(targetUid)
                    .orElseThrow(() -> new ProfileNotFoundException(targetUid, true));
            if (profile.getAccountStatus() == AccountStatus.SUSPENDED) {
                throw new AccountSuspendedException();
            }
            storageKey = profile.getProfileImageStorageKey();
        } else {
            PublicProfile pub = userRepository.findPublicProfile(targetUid)
                    .orElseThrow(() -> new ProfileNotFoundException("Public profile not found for UID: " + targetUid));
            storageKey = pub.getProfileImageStorageKey();
        }

        if (storageKey == null || storageKey.isBlank()
                || !StorageKeyValidator.belongsToNamespace(storageKey, StorageKeyValidator.NAMESPACE_PROFILE_IMAGES)) {
            throw new ProfileNotFoundException("Profile image not found for UID: " + targetUid);
        }
        try {
            return configuredStorage().get(storageKey)
                    .orElseThrow(() -> new ProfileNotFoundException("Profile image not found for UID: " + targetUid));
        } catch (IOException e) {
            throw new MonitoringServiceUnavailableException("Failed to retrieve profile image", e);
        }
    }

    private ImageStorage configuredStorage() {
        ImageStorage storage = storageProvider != null ? storageProvider.getIfAvailable() : null;
        if (storage == null) {
            throw new MonitoringServiceUnavailableException("Image storage provider is not configured; select an approved provider before uploads");
        }
        return storage;
    }

    /**
     * Retrieves sanitized public profile projection.
     */
    public PublicProfileDTO getPublicProfile(String targetUid) {
        PublicProfile pub = userRepository.findPublicProfile(targetUid)
                .orElseThrow(() -> new ProfileNotFoundException("Public profile not found for UID: " + targetUid));

        return PublicProfileDTO.fromEntity(pub);
    }

    private void attachContextualRoles(UserProfileDTO dto, String uid) {
        List<FarmMembership> memberships = farmMembershipRepository.findActiveMembershipsByUser(uid);
        List<String> roles = new ArrayList<>();
        boolean isOwner = false;
        boolean isManager = false;

        for (FarmMembership m : memberships) {
            if (m.getRole() != null) {
                switch (m.getRole()) {
                    case OWNER -> isOwner = true;
                    case MANAGER -> isManager = true;
                    case OBSERVER -> {}
                }
            }
        }

        if (isOwner) roles.add("FARM_OWNER");
        if (isManager) roles.add("FARM_MANAGER");

        if (!isOwner && !isManager) {
            String primaryRole = dto.getContextualPermissions() != null
                    && dto.getContextualPermissions().get("primaryRole") != null
                    ? String.valueOf(dto.getContextualPermissions().get("primaryRole")).trim().toUpperCase()
                    : "";
            boolean isDeclaredFarmer = "FARMER".equals(primaryRole)
                    || "FIELD_FARMER".equals(primaryRole);
            boolean isDeclaredSpecialist = "SPECIALIST".equals(primaryRole);
            boolean hasActiveAssignments = false;
            if (!isDeclaredFarmer && !isDeclaredSpecialist && fieldAssignmentRepository != null) {
                try {
                    hasActiveAssignments = !fieldAssignmentRepository
                            .findActiveAssignmentsByFarmerPage(uid, null, 1)
                            .items()
                            .isEmpty();
                } catch (Exception e) {
                    log.debug("Could not inspect farmer assignments during role resolution for {}: {}", uid, e.getMessage());
                }
            }
            if (isDeclaredSpecialist) {
                roles.add("SPECIALIST");
                roles.add("FARMER");
            } else if (isDeclaredFarmer || hasActiveAssignments) {
                roles.add("FARMER");
            }
        }

        roles.add("GENERAL_USER");

        dto.setActiveRoles(roles);
    }
}
