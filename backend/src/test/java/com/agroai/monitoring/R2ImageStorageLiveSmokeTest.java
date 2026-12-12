package com.agroai.monitoring;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable;
import software.amazon.awssdk.services.s3.model.S3Exception;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;

/**
 * Opt-in live Cloudflare R2 smoke test.
 * Skipped during normal Maven builds; runs only when AGROAI_LIVE_R2_SMOKE=true
 * and all required R2 environment variables are present in the process environment.
 */
@EnabledIfEnvironmentVariable(named = "AGROAI_LIVE_R2_SMOKE", matches = "true")
class R2ImageStorageLiveSmokeTest {

    // Minimal valid 1x1 transparent PNG (67 bytes)
    private static final byte[] TINY_VALID_PNG = new byte[]{
            (byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A,
            0x00, 0x00, 0x00, 0x0D, 0x49, 0x48, 0x44, 0x52,
            0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
            0x08, 0x06, 0x00, 0x00, 0x00, 0x1F, 0x15, (byte) 0xC4, (byte) 0x89,
            0x00, 0x00, 0x00, 0x0A, 0x49, 0x44, 0x41, 0x54,
            0x78, (byte) 0x9C, 0x63, 0x00, 0x01, 0x00, 0x00, 0x05,
            0x00, 0x01, 0x0D, 0x0A, 0x2D, (byte) 0xB4,
            0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4E, 0x44,
            (byte) 0xAE, 0x42, 0x60, (byte) 0x82
    };

    @Test
    void roundTripUploadDownloadVerifyAndDeleteInPrivateBucket() throws Exception {
        String provider = System.getenv("AGROAI_STORAGE_PROVIDER");
        String endpoint = System.getenv("AGROAI_R2_ENDPOINT");
        String accessKey = System.getenv("AGROAI_R2_ACCESS_KEY_ID");
        String secretKey = System.getenv("AGROAI_R2_SECRET_ACCESS_KEY");
        String privateBucket = System.getenv("AGROAI_R2_PRIVATE_BUCKET");

        assertEquals("r2", provider, "AGROAI_STORAGE_PROVIDER must be 'r2'");
        assertEquals("agroai-private-media", privateBucket, "AGROAI_R2_PRIVATE_BUCKET must be 'agroai-private-media'");

        MonitoringStorageConfiguration config = new MonitoringStorageConfiguration();
        String key = StorageKeyValidator.generateKey(StorageKeyValidator.NAMESPACE_CROP_IMAGES, "png");
        String objectPath = StorageKeyValidator.resolveObjectName(key);
        System.out.println("[R2-LIVE-SMOKE] Target bucket=agroai-private-media objectKey=" + objectPath);

        boolean uploaded = false;
        Throwable primaryFailure = null;

        try (R2ImageStorage storage = (R2ImageStorage) config.r2ImageStorage(endpoint, accessKey, secretKey, privateBucket)) {
            ImageStorage imageStorage = storage;

            String missingProbeKey = StorageKeyValidator.generateKey(StorageKeyValidator.NAMESPACE_CROP_IMAGES, "png");
            try {
                Optional<ImageStorage.StoredImage> probeResult = imageStorage.get(missingProbeKey);
                assertTrue(
                        probeResult.isEmpty(),
                        "Read-access probe on nonexistent key must return 404/NoSuchKey (empty Optional): "
                                + StorageKeyValidator.resolveObjectName(missingProbeKey));
                System.out.println("[R2-LIVE-SMOKE] Read-access probe confirmed genuine NoSuchKey/404 for nonexistent object.");
            } catch (Throwable probeFailure) {
                logSafeS3Diagnostics("read_probe", probeFailure);
                throw probeFailure;
            }

            try {
                imageStorage.put(key, TINY_VALID_PNG);
                uploaded = true;

                Optional<ImageStorage.StoredImage> downloaded = imageStorage.get(key);
                assertTrue(downloaded.isPresent(), "Uploaded smoke-test object must exist: " + objectPath);
                assertArrayEquals(TINY_VALID_PNG, downloaded.get().content(), "Downloaded bytes must match uploaded bytes");
                assertEquals("image/png", downloaded.get().contentType());
            } catch (Throwable t) {
                logSafeS3Diagnostics("upload_or_download", t);
                primaryFailure = t;
                throw t;
            } finally {
                if (uploaded) {
                    try {
                        imageStorage.delete(key);
                    } catch (Throwable cleanupFailure) {
                        logSafeS3Diagnostics("cleanup_delete", cleanupFailure);
                        System.err.println("[R2-LIVE-SMOKE] Cleanup failed for bucket=agroai-private-media objectKey=" + objectPath);
                        if (primaryFailure != null) {
                            primaryFailure.addSuppressed(cleanupFailure);
                        } else {
                            throw new IllegalStateException(
                                    "Cleanup failed for temporary R2 object " + objectPath + " in bucket agroai-private-media",
                                    cleanupFailure);
                        }
                    }
                }
            }

            Optional<ImageStorage.StoredImage> afterDelete = imageStorage.get(key);
            assertTrue(afterDelete.isEmpty(), "Smoke-test object must be removed after delete(): " + objectPath);
        }
    }

    private static void logSafeS3Diagnostics(String phase, Throwable error) {
        S3Exception s3 = findS3Exception(error, 0);
        if (s3 == null) {
            System.err.printf("[R2-LIVE-SMOKE] phase=%s errorType=%s message=%s%n",
                    phase,
                    error.getClass().getSimpleName(),
                    error.getMessage());
            return;
        }
        var details = s3.awsErrorDetails();
        String errorCode = details != null ? details.errorCode() : null;
        String errorMessage = details != null ? details.errorMessage() : s3.getMessage();
        System.err.printf(
                "[R2-LIVE-SMOKE] phase=%s statusCode=%d errorCode=%s errorMessage=%s requestId=%s extendedRequestId=%s%n",
                phase,
                s3.statusCode(),
                errorCode,
                errorMessage,
                s3.requestId(),
                s3.extendedRequestId());
    }

    private static S3Exception findS3Exception(Throwable throwable, int depth) {
        if (throwable == null || depth > 8) {
            return null;
        }
        if (throwable instanceof S3Exception s3) {
            return s3;
        }
        return findS3Exception(throwable.getCause(), depth + 1);
    }
}
