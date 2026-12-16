package com.agroai.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestTemplate;
import org.springframework.boot.web.client.RestTemplateBuilder;

class AiInferenceClientAvailabilityTest {

    @Test
    void availabilitySendsTheConfiguredBackendServiceKeyAndConsumesResponse() {
        AtomicReference<MockRestServiceServer> availabilityServer = new AtomicReference<>();
        RestTemplateBuilder builder = new RestTemplateBuilder().additionalCustomizers(
                (RestTemplate template) -> availabilityServer.set(MockRestServiceServer.bindTo(template).build()));
        AiInferenceClient client = new AiInferenceClient(builder,
                "http://localhost:8000", 1000, 1000, 1000, 0, "test-service-key");

        availabilityServer.get().expect(requestTo("http://localhost:8000/api/v1/inference/availability"))
                .andExpect(method(HttpMethod.GET))
                .andExpect(header("X-AI-Service-Key", "test-service-key"))
                .andRespond(withSuccess("{\"available\":false,\"status\":\"MODEL_UNAVAILABLE\"}",
                        MediaType.APPLICATION_JSON));

        Map<String, Object> response = client.availability();

        assertThat(response).containsEntry("available", false).containsEntry("status", "MODEL_UNAVAILABLE");
        availabilityServer.get().verify();
    }

    @Test
    void availabilityFailsClosedWhenNoBackendServiceKeyIsConfigured() {
        AiInferenceClient client = new AiInferenceClient(new RestTemplateBuilder(),
                "http://localhost:8000", 1000, 1000, 1000, 0, " ");

        assertThatThrownBy(client::availability)
                .isInstanceOf(IllegalStateException.class)
                .hasMessage("AI service authentication is not configured");
    }
}
