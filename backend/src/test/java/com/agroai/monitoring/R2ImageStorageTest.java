package com.agroai.monitoring;

import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import software.amazon.awssdk.core.ResponseBytes;
import software.amazon.awssdk.core.exception.SdkClientException;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.DeleteObjectRequest;
import software.amazon.awssdk.services.s3.model.GetObjectRequest;
import software.amazon.awssdk.services.s3.model.GetObjectResponse;
import software.amazon.awssdk.services.s3.model.NoSuchKeyException;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;
import software.amazon.awssdk.services.s3.model.S3Exception;

import java.io.IOException;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class R2ImageStorageTest {
    private static final String PRIVATE_BUCKET = "agroai-private-media";

    @Test
    void rejectsBlankBucketNameFailClosed() {
        S3Client mockS3 = mock(S3Client.class);
        assertThrows(IllegalStateException.class, () -> new R2ImageStorage(mockS3, "  "));
        assertThrows(IllegalStateException.class, () -> new R2ImageStorage(mockS3, null));
    }

    @Test
    void rejectsInvalidOrTraversalStorageKeys() {
        S3Client mockS3 = mock(S3Client.class);
        R2ImageStorage adapter = new R2ImageStorage(mockS3, PRIVATE_BUCKET);
        assertThrows(IllegalArgumentException.class, () -> adapter.put("../etc/passwd", new byte[]{1, 2}));
        assertThrows(IllegalArgumentException.class, () -> adapter.get("crop-images/not-a-uuid.png"));
        assertThrows(IllegalArgumentException.class, () -> adapter.delete("123.exe"));
        assertThrows(IllegalArgumentException.class, () -> adapter.put(null, new byte[]{1, 2}));
    }

    @Test
    void rejectsEmptyContent() {
        S3Client mockS3 = mock(S3Client.class);
        R2ImageStorage adapter = new R2ImageStorage(mockS3, PRIVATE_BUCKET);
        String key = UUID.randomUUID() + ".png";
        assertThrows(IllegalArgumentException.class, () -> adapter.put(key, new byte[0]));
        assertThrows(IllegalArgumentException.class, () -> adapter.put(key, null));
    }

    @Test
    void putsGetsAndDeletesPrivateObjectInPrivateBucketWithCropImagesPrefix() throws IOException {
        S3Client mockS3 = mock(S3Client.class);
        R2ImageStorage adapter = new R2ImageStorage(mockS3, PRIVATE_BUCKET);
        String key = UUID.randomUUID() + ".png";
        byte[] payload = new byte[]{10, 20, 30};

        adapter.put(key, payload);

        ArgumentCaptor<PutObjectRequest> putCaptor = ArgumentCaptor.forClass(PutObjectRequest.class);
        verify(mockS3).putObject(putCaptor.capture(), any(RequestBody.class));
        assertEquals(PRIVATE_BUCKET, putCaptor.getValue().bucket());
        assertEquals("crop-images/" + key, putCaptor.getValue().key());
        assertEquals("image/png", putCaptor.getValue().contentType());

        GetObjectResponse meta = GetObjectResponse.builder().contentType("image/png").build();
        ResponseBytes<GetObjectResponse> responseBytes = ResponseBytes.fromByteArray(meta, payload);
        when(mockS3.getObjectAsBytes(any(GetObjectRequest.class))).thenReturn(responseBytes);

        Optional<ImageStorage.StoredImage> retrieved = adapter.get(key);
        assertTrue(retrieved.isPresent());
        assertArrayEquals(payload, retrieved.get().content());
        assertEquals("image/png", retrieved.get().contentType());

        ArgumentCaptor<GetObjectRequest> getCaptor = ArgumentCaptor.forClass(GetObjectRequest.class);
        verify(mockS3).getObjectAsBytes(getCaptor.capture());
        assertEquals(PRIVATE_BUCKET, getCaptor.getValue().bucket());
        assertEquals("crop-images/" + key, getCaptor.getValue().key());

        adapter.delete(key);
        ArgumentCaptor<DeleteObjectRequest> delCaptor = ArgumentCaptor.forClass(DeleteObjectRequest.class);
        verify(mockS3).deleteObject(delCaptor.capture());
        assertEquals(PRIVATE_BUCKET, delCaptor.getValue().bucket());
        assertEquals("crop-images/" + key, delCaptor.getValue().key());

        adapter.close();
        verify(mockS3).close();
    }

    @Test
    void returnsEmptyOptionalWhenObjectIsMissing() throws IOException {
        S3Client mockS3 = mock(S3Client.class);
        R2ImageStorage adapter = new R2ImageStorage(mockS3, PRIVATE_BUCKET);
        String key = UUID.randomUUID() + ".jpg";

        when(mockS3.getObjectAsBytes(any(GetObjectRequest.class)))
                .thenThrow(NoSuchKeyException.builder().message("missing").build());
        assertTrue(adapter.get(key).isEmpty());

        when(mockS3.getObjectAsBytes(any(GetObjectRequest.class)))
                .thenThrow(S3Exception.builder().statusCode(404).message("Not Found").build());
        assertTrue(adapter.get(key).isEmpty());
    }

    @Test
    void wrapsSdkExceptionsAsIOExceptionOnPutGetAndDelete() {
        S3Client mockS3 = mock(S3Client.class);
        R2ImageStorage adapter = new R2ImageStorage(mockS3, PRIVATE_BUCKET);
        String key = UUID.randomUUID() + ".jpg";

        when(mockS3.putObject(any(PutObjectRequest.class), any(RequestBody.class)))
                .thenThrow(SdkClientException.create("R2 network error"));
        assertThrows(IOException.class, () -> adapter.put(key, new byte[]{1, 2, 3}));

        when(mockS3.getObjectAsBytes(any(GetObjectRequest.class)))
                .thenThrow(S3Exception.builder().statusCode(503).message("R2 unavailable").build());
        assertThrows(IOException.class, () -> adapter.get(key));

        when(mockS3.deleteObject(any(DeleteObjectRequest.class)))
                .thenThrow(SdkClientException.create("R2 delete failed"));
        assertThrows(IOException.class, () -> adapter.delete(key));
    }

    @Test
    void supportsNamespacedProfileAndFarmBannerKeysWithoutDoublePrefixing() throws IOException {
        S3Client mockS3 = mock(S3Client.class);
        R2ImageStorage adapter = new R2ImageStorage(mockS3, PRIVATE_BUCKET);
        String profileKey = "profile-images/" + UUID.randomUUID() + ".png";
        String bannerKey = "farm-banners/" + UUID.randomUUID() + ".jpg";
        byte[] payload = new byte[]{1, 2, 3, 4};

        adapter.put(profileKey, payload);
        adapter.put(bannerKey, payload);

        ArgumentCaptor<PutObjectRequest> putCaptor = ArgumentCaptor.forClass(PutObjectRequest.class);
        verify(mockS3, times(2)).putObject(putCaptor.capture(), any(RequestBody.class));
        assertEquals(profileKey, putCaptor.getAllValues().get(0).key());
        assertEquals("image/png", putCaptor.getAllValues().get(0).contentType());
        assertEquals(bannerKey, putCaptor.getAllValues().get(1).key());
        assertEquals("image/jpeg", putCaptor.getAllValues().get(1).contentType());

        assertThrows(IllegalArgumentException.class, () -> adapter.put("other-ns/" + UUID.randomUUID() + ".png", payload));
    }
}
