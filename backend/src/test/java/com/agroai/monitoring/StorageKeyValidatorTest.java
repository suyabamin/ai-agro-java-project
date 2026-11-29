package com.agroai.monitoring;

import org.junit.jupiter.api.Test;

import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

class StorageKeyValidatorTest {

    @Test
    void acceptsValidNamespacedKeysForAllApprovedNamespaces() {
        String id = UUID.randomUUID().toString();
        assertEquals("crop-images/" + id + ".png", StorageKeyValidator.resolveObjectName("crop-images/" + id + ".png"));
        assertEquals("profile-images/" + id + ".jpg", StorageKeyValidator.resolveObjectName("profile-images/" + id + ".jpg"));
        assertEquals("farm-banners/" + id + ".png", StorageKeyValidator.resolveObjectName("farm-banners/" + id + ".png"));
    }

    @Test
    void preservesLegacyBareKeysMappedToCropImagesInObjectStorage() {
        String id = UUID.randomUUID().toString();
        assertEquals("crop-images/" + id + ".jpg", StorageKeyValidator.resolveObjectName(id + ".jpg"));
        assertEquals(id + ".png", StorageKeyValidator.resolveLocalRelativePath(id + ".png"));
        assertTrue(StorageKeyValidator.belongsToNamespace(id + ".png", StorageKeyValidator.NAMESPACE_CROP_IMAGES));
        assertFalse(StorageKeyValidator.belongsToNamespace(id + ".png", StorageKeyValidator.NAMESPACE_PROFILE_IMAGES));
    }

    @Test
    void rejectsUnknownNamespacesTraversalMalformedUuidsAndBadExtensions() {
        String id = UUID.randomUUID().toString();
        assertThrows(IllegalArgumentException.class, () -> StorageKeyValidator.resolveObjectName("unknown/" + id + ".png"));
        assertThrows(IllegalArgumentException.class, () -> StorageKeyValidator.resolveObjectName("../crop-images/" + id + ".png"));
        assertThrows(IllegalArgumentException.class, () -> StorageKeyValidator.resolveObjectName("profile-images/../" + id + ".png"));
        assertThrows(IllegalArgumentException.class, () -> StorageKeyValidator.resolveObjectName("profile-images/not-a-uuid.png"));
        assertThrows(IllegalArgumentException.class, () -> StorageKeyValidator.resolveObjectName("farm-banners/" + id + ".jpeg"));
        assertThrows(IllegalArgumentException.class, () -> StorageKeyValidator.resolveObjectName("farm-banners/" + id + ".exe"));
        assertThrows(IllegalArgumentException.class, () -> StorageKeyValidator.resolveObjectName(null));
        assertThrows(IllegalArgumentException.class, () -> StorageKeyValidator.resolveObjectName("   "));
    }

    @Test
    void generatesValidNamespacedKeysAndChecksMembership() {
        String key = StorageKeyValidator.generateKey(StorageKeyValidator.NAMESPACE_FARM_BANNERS, "jpg");
        assertTrue(key.startsWith("farm-banners/"));
        assertTrue(key.endsWith(".jpg"));
        assertTrue(StorageKeyValidator.belongsToNamespace(key, StorageKeyValidator.NAMESPACE_FARM_BANNERS));
        assertFalse(StorageKeyValidator.belongsToNamespace(key, StorageKeyValidator.NAMESPACE_CROP_IMAGES));
        assertEquals("image/jpeg", StorageKeyValidator.contentTypeFor(key));
    }
}
