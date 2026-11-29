package com.agroai.filter;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.MDC;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.UUID;

/**
 * Servlet filter that assigns a request correlation ID and stores it in the SLF4J MDC so
 * every log line produced during a request automatically includes the ID.
 *
 * <p>The ID is sourced (in order of precedence) from:
 * <ol>
 *   <li>The incoming {@code X-Request-Id} header (sent by trusted internal callers).</li>
 *   <li>A freshly generated {@link UUID} when no header is present.</li>
 * </ol>
 *
 * <p>The resolved ID is written back to the response as {@code X-Request-Id} so callers can
 * correlate their own logs. The MDC key is {@code "requestId"} which matches the propagation
 * key used by {@code AiInferenceClient} when forwarding requests to the AI service.
 */
@Component
@Order(1)
public class RequestIdMdcFilter extends OncePerRequestFilter {

    static final String REQUEST_ID_HEADER = "X-Request-Id";
    static final String MDC_KEY = "requestId";

    @Override
    protected void doFilterInternal(HttpServletRequest request,
                                    HttpServletResponse response,
                                    FilterChain filterChain) throws ServletException, IOException {
        String requestId = request.getHeader(REQUEST_ID_HEADER);
        if (requestId == null || requestId.isBlank()) {
            requestId = UUID.randomUUID().toString();
        }
        MDC.put(MDC_KEY, requestId);
        response.setHeader(REQUEST_ID_HEADER, requestId);
        try {
            filterChain.doFilter(request, response);
        } finally {
            MDC.remove(MDC_KEY);
        }
    }
}
