package com.agroai.monitoring;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

import java.net.InetSocketAddress;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;

class MonitoringStorageConfigurationTest {
    private final ApplicationContextRunner runner = new ApplicationContextRunner()
            .withUserConfiguration(MonitoringStorageConfiguration.class);

    @Test
    void localProviderIsAvailableOnlyWhenExplicitlySelectedInDevelopment() {
        runner.withPropertyValues("spring.profiles.active=dev", "agroai.storage.provider=local")
                .run(context -> assertThat(context).hasSingleBean(ImageStorage.class));
    }

    @Test
    void productionProfileDoesNotCreateLocalStorageWhenProviderIsMissing() {
        runner.withPropertyValues("spring.profiles.active=prod")
                .run(context -> assertThat(context).doesNotHaveBean(ImageStorage.class));
    }

    @Test
    void developmentProfileDoesNotSilentlySelectLocalStorageWhenProviderIsMissing() {
        runner.withPropertyValues("spring.profiles.active=dev")
                .run(context -> assertThat(context).doesNotHaveBean(ImageStorage.class));
    }

    @Test
    void localProviderIsAvailableInDefaultNonProdProfileWhenSelected() {
        runner.withPropertyValues("agroai.storage.provider=local")
                .run(context -> assertThat(context).hasSingleBean(ImageStorage.class));
    }

    @Test
    void productionProfileRejectsLocalStorageEvenIfRequested() {
        runner.withPropertyValues("spring.profiles.active=prod", "agroai.storage.provider=local")
                .run(context -> assertThat(context).doesNotHaveBean(ImageStorage.class));
    }

    @Test
    void gcsProviderFailsClosedWhenBucketNameIsMissing() {
        runner.withPropertyValues("spring.profiles.active=prod", "agroai.storage.provider=gcs")
                .run(context -> assertThat(context).hasFailed());
    }

    @Test
    void r2ProviderFailsClosedWhenCredentialsOrEndpointAreMissing() {
        runner.withPropertyValues("spring.profiles.active=prod", "agroai.storage.provider=r2")
                .run(context -> {
                    assertThat(context).hasFailed();
                    assertThat(context.getStartupFailure()).hasStackTraceContaining("AGROAI_R2_ENDPOINT");
                });

        runner.withPropertyValues(
                        "spring.profiles.active=prod",
                        "agroai.storage.provider=r2",
                        "agroai.storage.r2.endpoint=https://example-account.r2.cloudflarestorage.com",
                        "agroai.storage.r2.access-key-id=test-ak",
                        "agroai.storage.r2.private-bucket=agroai-private-media")
                .run(context -> {
                    assertThat(context).hasFailed();
                    assertThat(context.getStartupFailure()).hasStackTraceContaining("AGROAI_R2_SECRET_ACCESS_KEY");
                    assertThat(context.getStartupFailure().toString()).doesNotContain("test-ak");
                });
    }

    @Test
    void r2ProviderCreatesR2ImageStorageWhenValidConfigurationIsProvided() {
        runner.withPropertyValues(
                        "spring.profiles.active=prod",
                        "agroai.storage.provider=r2",
                        "agroai.storage.r2.endpoint=https://example-account.r2.cloudflarestorage.com",
                        "agroai.storage.r2.access-key-id=test-access-key",
                        "agroai.storage.r2.secret-access-key=test-secret-key",
                        "agroai.storage.r2.private-bucket=agroai-private-media")
                .run(context -> {
                    assertThat(context).hasNotFailed();
                    assertThat(context).hasSingleBean(ImageStorage.class);
                    assertThat(context.getBean(ImageStorage.class)).isInstanceOf(R2ImageStorage.class);
                });
    }

    @Test
    void r2PutObjectDisablesAwsChunkedEncodingAndSendsStandardSha256AndContentLength() throws Exception {
        byte[] payload = new byte[]{
                (byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x01, 0x02, 0x03
        };
        String expectedSha256 = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(payload));

        AtomicReference<String> capturedMethod = new AtomicReference<>();
        AtomicReference<String> capturedUri = new AtomicReference<>();
        AtomicReference<Map<String, List<String>>> capturedHeaders = new AtomicReference<>();
        AtomicReference<byte[]> capturedBody = new AtomicReference<>();

        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", exchange -> {
            capturedMethod.set(exchange.getRequestMethod());
            capturedUri.set(exchange.getRequestURI().toString());
            capturedHeaders.set(Map.copyOf(exchange.getRequestHeaders()));
            capturedBody.set(exchange.getRequestBody().readAllBytes());
            exchange.sendResponseHeaders(200, -1);
            exchange.close();
        });
        server.start();

        String storageKey = StorageKeyValidator.generateKey(StorageKeyValidator.NAMESPACE_CROP_IMAGES, "png");
        MonitoringStorageConfiguration config = new MonitoringStorageConfiguration();
        try (R2ImageStorage storage = (R2ImageStorage) config.r2ImageStorage(
                "http://127.0.0.1:" + server.getAddress().getPort(),
                "test-access-key",
                "test-secret-key",
                "agroai-private-media")) {
            storage.put(storageKey, payload);
        } finally {
            server.stop(0);
        }

        assertThat(capturedMethod.get()).isEqualTo("PUT");
        assertThat(capturedUri.get()).isEqualTo("/agroai-private-media/" + storageKey);
        assertThat(capturedBody.get()).isEqualTo(payload);

        Map<String, List<String>> headers = capturedHeaders.get();
        String contentEncoding = headers.getOrDefault("Content-encoding", List.of()).stream().findFirst().orElse("");
        String contentSha256 = headers.getOrDefault("X-amz-content-sha256", List.of()).stream().findFirst().orElse("");
        String contentLength = headers.getOrDefault("Content-length", List.of()).stream().findFirst().orElse("");
        String contentType = headers.getOrDefault("Content-type", List.of()).stream().findFirst().orElse("");
        String authorization = headers.getOrDefault("Authorization", List.of()).stream().findFirst().orElse("");

        assertThat(contentEncoding).doesNotContainIgnoringCase("aws-chunked");
        assertThat(contentSha256).doesNotContain("STREAMING-AWS4-HMAC-SHA256-PAYLOAD");
        assertThat(contentSha256).isEqualTo(expectedSha256);
        assertThat(contentLength).isEqualTo(String.valueOf(payload.length));
        assertThat(contentType).isEqualTo("image/png");
        assertThat(authorization).contains("/auto/s3/aws4_request");
    }
}
