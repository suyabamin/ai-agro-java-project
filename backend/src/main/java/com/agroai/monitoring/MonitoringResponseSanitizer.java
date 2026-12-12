package com.agroai.monitoring;

import com.agroai.repository.CursorPage;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Sanitizes internal storage keys from HTTP API responses while preserving
 * non-sensitive image/file availability indicators for authorized clients.
 */
public final class MonitoringResponseSanitizer {
    private MonitoringResponseSanitizer() {
    }

    public static Map<String, Object> sanitizeRecord(Map<String, Object> source) {
        if (source == null) {
            return null;
        }
        Map<String, Object> copy = new LinkedHashMap<>(source);
        Object rawStorageKey = copy.remove("storageKey");
        Object rawAnalysisStorageKey = copy.remove("imageStorageKey");
        if (!copy.containsKey("hasImage")) {
            boolean hasImg = hasText(rawAnalysisStorageKey)
                    || (hasText(rawStorageKey) && Boolean.TRUE.equals(copy.get("hasFile")))
                    || (hasText(rawStorageKey) && !Boolean.TRUE.equals(copy.get("deleted")));
            if (hasImg || rawAnalysisStorageKey != null || rawStorageKey != null) {
                copy.put("hasImage", hasImg);
            }
        }
        Object researchReport = copy.get("researchReport");
        if (researchReport instanceof Map<?, ?> reportMap) {
            Map<String, Object> cleanReport = new LinkedHashMap<>();
            for (Map.Entry<?, ?> entry : reportMap.entrySet()) {
                String k = String.valueOf(entry.getKey());
                if (!"storageKey".equals(k) && !"imageStorageKey".equals(k)) {
                    cleanReport.put(k, entry.getValue());
                }
            }
            copy.put("researchReport", cleanReport);
        }
        return copy;
    }

    public static List<Map<String, Object>> sanitizeList(List<Map<String, Object>> items) {
        if (items == null) {
            return List.of();
        }
        return items.stream().map(MonitoringResponseSanitizer::sanitizeRecord).toList();
    }

    public static CursorPage<Map<String, Object>> sanitizePage(CursorPage<Map<String, Object>> page) {
        if (page == null) {
            return new CursorPage<>(List.of(), null, false);
        }
        return new CursorPage<>(sanitizeList(page.items()), page.nextCursor(), page.hasNext());
    }

    private static boolean hasText(Object value) {
        return value != null && !String.valueOf(value).isBlank();
    }
}
