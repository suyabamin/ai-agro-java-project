package com.agroai.monitoring;

import software.amazon.awssdk.core.ResponseBytes;
import software.amazon.awssdk.core.exception.SdkException;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.DeleteObjectRequest;
import software.amazon.awssdk.services.s3.model.GetObjectRequest;
import software.amazon.awssdk.services.s3.model.GetObjectResponse;
import software.amazon.awssdk.services.s3.model.NoSuchKeyException;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;
import software.amazon.awssdk.services.s3.model.S3Exception;

import java.io.IOException;
import java.util.Objects;
import java.util.Optional;

/**
 * Private Cloudflare R2 (S3-compatible) object storage adapter for crop leaf images.
 * Objects are stored strictly in the configured private bucket under {@code crop-images/}
 * and are never exposed via public URLs; all access is mediated by backend authorization.
 */
public class R2ImageStorage implements ImageStorage, AutoCloseable {
    static final String OBJECT_PREFIX = "crop-images/";

    private final S3Client s3Client;
    private final String bucketName;

    public R2ImageStorage(S3Client s3Client, String bucketName) {
        if (bucketName == null || bucketName.isBlank()) {
            throw new IllegalStateException("AGROAI_R2_PRIVATE_BUCKET (agroai.storage.r2.private-bucket) must be configured when agroai.storage.provider=r2");
        }
        this.s3Client = Objects.requireNonNull(s3Client, "R2 S3Client must not be null");
        this.bucketName = bucketName.trim();
    }

    @Override
    public void put(String storageKey, byte[] content) throws IOException {
        if (content == null || content.length == 0) {
            throw new IllegalArgumentException("Image content must not be empty");
        }
        String objectName = resolveObjectName(storageKey);
        String contentType = contentTypeFor(storageKey);
        PutObjectRequest request = PutObjectRequest.builder()
                .bucket(bucketName)
                .key(objectName)
                .contentType(contentType)
                .build();
        try {
            s3Client.putObject(request, RequestBody.fromBytes(content));
        } catch (SdkException e) {
            throw new IOException("Failed to store image object in R2 private bucket", e);
        }
    }

    @Override
    public Optional<StoredImage> get(String storageKey) throws IOException {
        String objectName = resolveObjectName(storageKey);
        GetObjectRequest request = GetObjectRequest.builder()
                .bucket(bucketName)
                .key(objectName)
                .build();
        try {
            ResponseBytes<GetObjectResponse> response = s3Client.getObjectAsBytes(request);
            if (response == null) {
                return Optional.empty();
            }
            String responseContentType = response.response() != null ? response.response().contentType() : null;
            String contentType = responseContentType != null && !responseContentType.isBlank()
                    ? responseContentType
                    : contentTypeFor(storageKey);
            return Optional.of(new StoredImage(response.asByteArray(), contentType));
        } catch (NoSuchKeyException e) {
            return Optional.empty();
        } catch (S3Exception e) {
            if (e.statusCode() == 404) {
                return Optional.empty();
            }
            throw new IOException("Failed to retrieve image object from R2 private bucket", e);
        } catch (SdkException e) {
            throw new IOException("Failed to retrieve image object from R2 private bucket", e);
        }
    }

    @Override
    public void delete(String storageKey) throws IOException {
        String objectName = resolveObjectName(storageKey);
        DeleteObjectRequest request = DeleteObjectRequest.builder()
                .bucket(bucketName)
                .key(objectName)
                .build();
        try {
            s3Client.deleteObject(request);
        } catch (SdkException e) {
            throw new IOException("Failed to delete image object from R2 private bucket", e);
        }
    }

    @Override
    public void close() {
        s3Client.close();
    }

    static String resolveObjectName(String storageKey) {
        if (storageKey == null || !storageKey.matches("[0-9a-fA-F-]{36}\\.(png|jpg)")) {
            throw new IllegalArgumentException("Invalid opaque storage key");
        }
        return OBJECT_PREFIX + storageKey;
    }

    private static String contentTypeFor(String storageKey) {
        return storageKey.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg";
    }
}
