package com.agroai.monitoring;

import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Validates and resolves opaque image storage keys across all storage providers.
 * Enforces strict namespace allowlisting, UUID format, and extension allowlisting
 * while preserving backward compatibility for legacy bare crop-image keys.
 */
public final class StorageKeyValidator {
    public static final String NAMESPACE_CROP_IMAGES = "crop-images";
    public static final String NAMESPACE_PROFILE_IMAGES = "profile-images";
    public static final String NAMESPACE_FARM_BANNERS = "farm-banners";

    private static final Set<String> ALLOWED_NAMESPACES = Set.of(
            NAMESPACE_CROP_IMAGES,
            NAMESPACE_PROFILE_IMAGES,
            NAMESPACE_FARM_BANNERS
    );

    private static final String UUID_REGEX = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";
    private static final Pattern LEGACY_KEY_PATTERN = Pattern.compile("^" + UUID_REGEX + "\\.(png|jpg)$");
    private static final Pattern NAMESPACED_KEY_PATTERN = Pattern.compile(
            "^(crop-images|profile-images|farm-banners)/" + UUID_REGEX + "\\.(png|jpg)$"
    );

    private StorageKeyValidator() {
    }

    /**
     * Generates a new opaque namespaced storage key.
     */
    public static String generateKey(String namespace, String extension) {
        if (namespace == null || !ALLOWED_NAMESPACES.contains(namespace)) {
            throw new IllegalArgumentException("Unsupported storage namespace");
        }
        if (!"png".equals(extension) && !"jpg".equals(extension)) {
            throw new IllegalArgumentException("Unsupported image extension");
        }
        return namespace + "/" + UUID.randomUUID() + "." + extension;
    }

    /**
     * Validates a storage key and resolves it to the canonical object key used in cloud buckets (R2/GCS).
     * Legacy bare keys (&lt;uuid&gt;.(png|jpg)) are mapped to crop-images/&lt;uuid&gt;.(png|jpg).
     */
    public static String resolveObjectName(String storageKey) {
        if (storageKey == null || storageKey.isBlank()) {
            throw new IllegalArgumentException("Invalid opaque storage key");
        }
        if (NAMESPACED_KEY_PATTERN.matcher(storageKey).matches()) {
            return storageKey;
        }
        if (LEGACY_KEY_PATTERN.matcher(storageKey).matches()) {
            return NAMESPACE_CROP_IMAGES + "/" + storageKey;
        }
        throw new IllegalArgumentException("Invalid opaque storage key");
    }

    /**
     * Validates a storage key for local filesystem storage, preserving legacy bare key paths
     * directly under the local root while supporting namespaced subdirectories.
     */
    public static String resolveLocalRelativePath(String storageKey) {
        if (storageKey == null || storageKey.isBlank()) {
            throw new IllegalArgumentException("Invalid opaque storage key");
        }
        if (NAMESPACED_KEY_PATTERN.matcher(storageKey).matches() || LEGACY_KEY_PATTERN.matcher(storageKey).matches()) {
            return storageKey;
        }
        throw new IllegalArgumentException("Invalid opaque storage key");
    }

    /**
     * Checks whether the storage key belongs to the expected namespace.
     */
    public static boolean belongsToNamespace(String storageKey, String expectedNamespace) {
        if (storageKey == null || expectedNamespace == null || !ALLOWED_NAMESPACES.contains(expectedNamespace)) {
            return false;
        }
        if (NAMESPACED_KEY_PATTERN.matcher(storageKey).matches()) {
            return storageKey.startsWith(expectedNamespace + "/");
        }
        return NAMESPACE_CROP_IMAGES.equals(expectedNamespace) && LEGACY_KEY_PATTERN.matcher(storageKey).matches();
    }

    /**
     * Resolves the canonical MIME type from a validated storage key.
     */
    public static String contentTypeFor(String storageKey) {
        if (storageKey == null) {
            throw new IllegalArgumentException("Invalid opaque storage key");
        }
        return storageKey.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg";
    }
}
