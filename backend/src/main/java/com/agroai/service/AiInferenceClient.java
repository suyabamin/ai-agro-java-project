package com.agroai.service;

import org.slf4j.MDC;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.web.client.RestTemplateBuilder;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestTemplate;

import java.time.Duration;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

/** Backend-only, authenticated AI service call. The AI service never writes Firestore. */
@Service
public class AiInferenceClient {
    /** Used for heavy inference calls (up to 20 s). */
    private final RestTemplate restTemplate;
    /** Used for long-running disease research orchestration calls (up to 110 s). */
    private final RestTemplate researchTemplate;
    /** Used for lightweight availability/health checks only (capped at 5 s). */
    private final RestTemplate availabilityTemplate;
    private final String endpoint;
    private final String serviceKey;
    private final long availabilityCacheMs;
    private volatile CachedAvailability cachedAvailability;

    private record CachedAvailability(Map<String, Object> body, long expiresAtMs) {}

    public AiInferenceClient(RestTemplateBuilder builder,
            @Value("${agroai.ai-service.base-url:http://localhost:8000}") String baseUrl,
            @Value("${agroai.ai-service.inference-timeout-ms:20000}") int timeoutMs,
            @Value("${agroai.ai-service.timeout-ms:5000}") int quickTimeoutMs,
            @Value("${agroai.ai-service.service-key:${AGROAI_AI_SERVICE_KEY:}}") String serviceKey) {
        this(builder, baseUrl, timeoutMs, quickTimeoutMs, 110000, 15000, serviceKey);
    }

    @Autowired
    public AiInferenceClient(RestTemplateBuilder builder,
            @Value("${agroai.ai-service.base-url:http://localhost:8000}") String baseUrl,
            @Value("${agroai.ai-service.inference-timeout-ms:20000}") int timeoutMs,
            @Value("${agroai.ai-service.timeout-ms:5000}") int quickTimeoutMs,
            @Value("${agroai.ai-service.research-timeout-ms:110000}") int researchTimeoutMs,
            @Value("${agroai.ai-service.availability-cache-ms:15000}") long availabilityCacheMs,
            @Value("${agroai.ai-service.service-key:${AGROAI_AI_SERVICE_KEY:}}") String serviceKey) {
        this.endpoint = baseUrl.replaceAll("/+$", "") + "/api/v1/inference/disease";
        this.serviceKey = serviceKey;
        this.availabilityCacheMs = Math.max(0L, availabilityCacheMs);
        this.restTemplate = builder.setConnectTimeout(Duration.ofMillis(timeoutMs))
                .setReadTimeout(Duration.ofMillis(timeoutMs)).build();
        this.researchTemplate = builder.setConnectTimeout(Duration.ofMillis(quickTimeoutMs))
                .setReadTimeout(Duration.ofMillis(researchTimeoutMs)).build();
        // Availability is a lightweight model-readiness check; use the shorter general timeout.
        this.availabilityTemplate = builder.setConnectTimeout(Duration.ofMillis(quickTimeoutMs))
                .setReadTimeout(Duration.ofMillis(quickTimeoutMs)).build();
    }

    private HttpHeaders baseHeaders() {
        HttpHeaders headers = new HttpHeaders();
        headers.set("X-AI-Service-Key", serviceKey);
        String reqId = MDC.get("requestId");
        headers.set("X-Request-Id", (reqId != null && !reqId.isBlank()) ? reqId : UUID.randomUUID().toString());
        return headers;
    }

    public Map<String, Object> inferDisease(byte[] imageBytes, String contentType) {
        if (serviceKey == null || serviceKey.isBlank()) throw new IllegalStateException("AI service authentication is not configured");
        HttpHeaders headers = baseHeaders();
        headers.setContentType(MediaType.parseMediaType(contentType));
        try {
            ResponseEntity<Map> response = restTemplate.postForEntity(endpoint,
                    new HttpEntity<>(imageBytes, headers), Map.class);
            if (!response.getStatusCode().is2xxSuccessful() || response.getBody() == null) {
                throw new IllegalStateException("AI service returned an invalid response");
            }
            @SuppressWarnings("unchecked") Map<String, Object> result = response.getBody();
            return result;
        } catch (RestClientException e) {
            throw new IllegalStateException("AI service request failed or timed out", e);
        }
    }

    public Map<String, Object> inferTabular(Map<String, Object> features) {
        if (serviceKey == null || serviceKey.isBlank()) throw new IllegalStateException("AI service authentication is not configured");
        HttpHeaders headers = baseHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        try {
            ResponseEntity<Map> response = restTemplate.postForEntity(
                    endpoint.replace("/inference/disease", "/inference/tabular"),
                    new HttpEntity<>(features, headers), Map.class);
            if (!response.getStatusCode().is2xxSuccessful() || response.getBody() == null) {
                throw new IllegalStateException("AI service returned an invalid response for tabular inference");
            }
            @SuppressWarnings("unchecked") Map<String, Object> result = response.getBody();
            return result;
        } catch (RestClientException e) {
            if (e instanceof org.springframework.web.client.HttpStatusCodeException hse) {
                org.slf4j.LoggerFactory.getLogger(AiInferenceClient.class).error(
                        "AI service tabular inference HTTP error: status={}, body={}",
                        hse.getStatusCode(), hse.getResponseBodyAsString(), e);
                throw new IllegalStateException("AI service tabular request failed: " + hse.getStatusCode() + " - " + hse.getResponseBodyAsString(), e);
            }
            throw new IllegalStateException("AI service tabular request failed or timed out: " + e.getMessage(), e);
        }
    }

    public Map<String, Object> availability() {
        if (serviceKey == null || serviceKey.isBlank()) throw new IllegalStateException("AI service authentication is not configured");
        long now = System.currentTimeMillis();
        CachedAvailability cached = this.cachedAvailability;
        if (cached != null && now < cached.expiresAtMs()) {
            return new LinkedHashMap<>(cached.body());
        }
        HttpHeaders headers = baseHeaders();
        try {
            // Use the short-timeout template: availability is a lightweight readiness probe.
            ResponseEntity<Map> response = availabilityTemplate.exchange(
                    endpoint.replace("/inference/disease", "/inference/availability"), HttpMethod.GET,
                    new HttpEntity<>(headers), Map.class);
            if (!response.getStatusCode().is2xxSuccessful() || response.getBody() == null) throw new IllegalStateException("AI availability response is invalid");
            @SuppressWarnings("unchecked") Map<String, Object> result = response.getBody();
            if (availabilityCacheMs > 0) {
                this.cachedAvailability = new CachedAvailability(Collections.unmodifiableMap(new LinkedHashMap<>(result)), now + availabilityCacheMs);
            }
            return result;
        } catch (RestClientException e) {
            this.cachedAvailability = null;
            throw new IllegalStateException("AI availability request failed or timed out", e);
        }
    }

    public Map<String, Object> researchDisease(Map<String, Object> payload) {
        if (serviceKey == null || serviceKey.isBlank()) throw new IllegalStateException("AI service authentication is not configured");
        HttpHeaders headers = baseHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        try {
            ResponseEntity<Map> response = researchTemplate.postForEntity(
                    endpoint.replace("/inference/disease", "/research/disease"),
                    new HttpEntity<>(payload, headers), Map.class);
            if (!response.getStatusCode().is2xxSuccessful() || response.getBody() == null) {
                throw new IllegalStateException("AI service returned an invalid response for disease research");
            }
            @SuppressWarnings("unchecked") Map<String, Object> result = response.getBody();
            return result;
        } catch (RestClientException e) {
            throw new IllegalStateException("AI research request failed or timed out: " + e.getMessage(), e);
        }
    }
}
