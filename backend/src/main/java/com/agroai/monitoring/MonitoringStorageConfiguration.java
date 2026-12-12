package com.agroai.monitoring;

import com.google.auth.oauth2.GoogleCredentials;
import com.google.cloud.storage.Storage;
import com.google.cloud.storage.StorageOptions;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.http.urlconnection.UrlConnectionHttpClient;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.S3Configuration;

import java.io.FileInputStream;
import java.io.IOException;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;

@Configuration
public class MonitoringStorageConfiguration {
    @Bean
    @Profile("!prod")
    @ConditionalOnProperty(name = "agroai.storage.provider", havingValue = "local")
    public ImageStorage localDevelopmentImageStorage(
            @Value("${agroai.storage.local-dir:${java.io.tmpdir}/agroai-images}") String root) throws IOException {
        return new LocalDevelopmentImageStorage(root);
    }

    @Bean
    @ConditionalOnProperty(name = "agroai.storage.provider", havingValue = "gcs")
    public ImageStorage gcsImageStorage(
            @Value("${agroai.storage.gcs.bucket-name:}") String bucketName,
            @Value("${agroai.firebase.credentials-path:}") String credentialsPath,
            @Value("${agroai.firebase.project-id:}") String projectId) throws IOException {
        if (bucketName == null || bucketName.isBlank()) {
            throw new IllegalStateException("AGROAI_GCS_BUCKET_NAME (agroai.storage.gcs.bucket-name) must be set when agroai.storage.provider=gcs");
        }
        GoogleCredentials credentials = resolveCredentials(credentialsPath);
        StorageOptions.Builder builder = StorageOptions.newBuilder().setCredentials(credentials);
        if (projectId != null && !projectId.isBlank()) {
            builder.setProjectId(projectId.trim());
        }
        Storage storage = builder.build().getService();
        return new GcsImageStorage(storage, bucketName);
    }

    @Bean(destroyMethod = "close")
    @ConditionalOnProperty(name = "agroai.storage.provider", havingValue = "r2")
    public ImageStorage r2ImageStorage(
            @Value("${agroai.storage.r2.endpoint:}") String endpoint,
            @Value("${agroai.storage.r2.access-key-id:}") String accessKeyId,
            @Value("${agroai.storage.r2.secret-access-key:}") String secretAccessKey,
            @Value("${agroai.storage.r2.private-bucket:}") String privateBucket) {
        String validEndpoint = requireNonBlank(endpoint, "AGROAI_R2_ENDPOINT (agroai.storage.r2.endpoint)");
        String validAccessKey = requireNonBlank(accessKeyId, "AGROAI_R2_ACCESS_KEY_ID (agroai.storage.r2.access-key-id)");
        String validSecretKey = requireNonBlank(secretAccessKey, "AGROAI_R2_SECRET_ACCESS_KEY (agroai.storage.r2.secret-access-key)");
        String validBucket = requireNonBlank(privateBucket, "AGROAI_R2_PRIVATE_BUCKET (agroai.storage.r2.private-bucket)");

        URI endpointUri = parseR2Endpoint(validEndpoint);
        S3Client s3Client = S3Client.builder()
                .endpointOverride(endpointUri)
                .region(Region.of("auto"))
                .credentialsProvider(StaticCredentialsProvider.create(
                        AwsBasicCredentials.create(validAccessKey, validSecretKey)))
                .serviceConfiguration(S3Configuration.builder()
                        .pathStyleAccessEnabled(true)
                        .chunkedEncodingEnabled(false)
                        .build())
                .httpClientBuilder(UrlConnectionHttpClient.builder())
                .build();
        return new R2ImageStorage(s3Client, validBucket);
    }

    private static String requireNonBlank(String value, String label) {
        if (value == null || value.isBlank()) {
            throw new IllegalStateException(label + " must be configured when agroai.storage.provider=r2");
        }
        return value.trim();
    }

    private static URI parseR2Endpoint(String endpoint) {
        try {
            URI uri = URI.create(endpoint);
            String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase();
            if ((!scheme.equals("https") && !scheme.equals("http")) || uri.getHost() == null || uri.getHost().isBlank()) {
                throw new IllegalStateException("AGROAI_R2_ENDPOINT must be a valid http(s) URL");
            }
            return uri;
        } catch (IllegalArgumentException e) {
            throw new IllegalStateException("AGROAI_R2_ENDPOINT is not a valid URI");
        }
    }

    private static GoogleCredentials resolveCredentials(String credentialsPath) throws IOException {
        if (credentialsPath != null && !credentialsPath.isBlank()) {
            Path path = Path.of(credentialsPath.trim());
            if (!Files.isRegularFile(path)) {
                throw new IllegalStateException("Configured GCS credentials file does not exist");
            }
            try (FileInputStream in = new FileInputStream(path.toFile())) {
                return GoogleCredentials.fromStream(in);
            }
        }
        return GoogleCredentials.getApplicationDefault();
    }
}
