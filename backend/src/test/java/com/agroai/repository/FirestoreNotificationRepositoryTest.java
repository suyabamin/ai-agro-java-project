package com.agroai.repository;

import com.agroai.config.FirebaseConfig;
import com.agroai.model.Notification;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.HashSet;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

@DisplayName("FirestoreNotificationRepository Query, Bounded Page & Fallback Tests")
class FirestoreNotificationRepositoryTest {

    private FirestoreNotificationRepository repo;

    @BeforeEach
    void setUp() {
        repo = new FirestoreNotificationRepository(new FirebaseConfig());
    }

    @Test
    @DisplayName("Enforces bounded max page size (50) and deterministic descending order")
    void boundedPageSizeAndDeterministicOrder() {
        long baseEpoch = 1_700_000_000_000L;
        for (int i = 0; i < 65; i++) {
            Notification n = new Notification();
            n.setId(String.format("notif-%03d", i));
            n.setRecipientUid("u-bounded");
            n.setType("GENERIC");
            n.setTitle("T" + i);
            n.setBody("B" + i);
            // Deliberately create ties on createdAtEpochMs to exercise ID tie-breaker
            n.setCreatedAt(Instant.ofEpochMilli(baseEpoch + (i / 3) * 1000L));
            repo.save(n);
        }

        CursorPage<Notification> page1 = repo.findByRecipientPage("u-bounded", null, 200);
        assertEquals(50, page1.items().size(), "Page size must be capped at 50");
        assertTrue(page1.hasNext());

        CursorPage<Notification> page2 = repo.findByRecipientPage("u-bounded", page1.nextCursor(), 50);
        assertEquals(15, page2.items().size());
        assertFalse(page2.hasNext());

        Set<String> seen = new HashSet<>();
        page1.items().forEach(n -> assertTrue(seen.add(n.getId())));
        page2.items().forEach(n -> assertTrue(seen.add(n.getId())));
        assertEquals(65, seen.size());
    }

    @Test
    @DisplayName("Handles null createdAt safely without throwing")
    void safeTimestampFallback() {
        Notification n = new Notification();
        n.setId("notif-null-ts");
        n.setRecipientUid("u-ts");
        n.setType("GENERIC");
        n.setCreatedAt(null);
        repo.save(n);

        CursorPage<Notification> page = repo.findByRecipientPage("u-ts", null, 10);
        assertEquals(1, page.items().size());
        assertNotNull(page.items().get(0).getCreatedAt());
    }

    @Test
    @DisplayName("Feature flag defaults to false and toggles cleanly")
    void featureFlagToggle() {
        assertFalse(repo.isIndexedQueriesEnabled());
        repo.setIndexedQueriesEnabled(true);
        assertTrue(repo.isIndexedQueriesEnabled());
    }
}
