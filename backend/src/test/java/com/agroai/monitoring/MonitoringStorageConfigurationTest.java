package com.agroai.monitoring;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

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
}
