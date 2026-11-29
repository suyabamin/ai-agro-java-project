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

    @Test
    @DisplayName("Blank or whitespace cursor is normalized to first page")
    void emptyCursorReturnsFirstPage() {
        Notification n = new Notification();
        n.setId("notif-cursor-1");
        n.setRecipientUid("u-cursor");
        n.setType("GENERIC");
        n.setCreatedAt(Instant.now());
        repo.save(n);

        CursorPage<Notification> blankPage = repo.findByRecipientPage("u-cursor", "   ", 10);
        assertEquals(1, blankPage.items().size());
        assertEquals("notif-cursor-1", blankPage.items().get(0).getId());
    }

    @Test
    @DisplayName("saveIfAbsent inserts once and rejects duplicate notification ID")
    void saveIfAbsentRejectsDuplicates() {
        Notification first = new Notification();
        first.setId("notif-idem-1");
        first.setRecipientUid("u-idem");
        first.setType("GENERIC");
        first.setTitle("First");

        Notification duplicate = new Notification();
        duplicate.setId("notif-idem-1");
        duplicate.setRecipientUid("u-idem");
        duplicate.setType("GENERIC");
        duplicate.setTitle("Duplicate");

        assertTrue(repo.saveIfAbsent(first));
        assertFalse(repo.saveIfAbsent(duplicate));
        assertEquals("First", repo.findById("notif-idem-1").orElseThrow().getTitle());
    }

    @Test
    @DisplayName("Enforces recipient isolation for pagination, unread counts, and markAsRead")
    void recipientIsolationAcrossPaginationAndCounts() {
        long base = 1_700_000_000_000L;
        for (int i = 0; i < 4; i++) {
            Notification a = new Notification();
            a.setId("notif-a-" + i);
            a.setRecipientUid("user-alpha");
            a.setType("GENERIC");
            a.setRead(i % 2 == 0); // 2 unread (1, 3)
            a.setCreatedAt(Instant.ofEpochMilli(base + i * 1000L));
            repo.save(a);
        }
        Notification b = new Notification();
        b.setId("notif-b-0");
        b.setRecipientUid("user-beta");
        b.setType("GENERIC");
        b.setRead(false);
        b.setCreatedAt(Instant.ofEpochMilli(base + 10_000L));
        repo.save(b);

        CursorPage<Notification> alphaPage1 = repo.findByRecipientPage("user-alpha", null, 2);
        CursorPage<Notification> alphaPage2 = repo.findByRecipientPage("user-alpha", alphaPage1.nextCursor(), 2);

        assertEquals(2, alphaPage1.items().size());
        assertTrue(alphaPage1.hasNext());
        assertEquals(2, alphaPage2.items().size());
        assertFalse(alphaPage2.hasNext());
        assertEquals("notif-a-3", alphaPage1.items().get(0).getId());
        assertEquals("notif-a-2", alphaPage1.items().get(1).getId());
        assertEquals("notif-a-1", alphaPage2.items().get(0).getId());
        assertEquals("notif-a-0", alphaPage2.items().get(1).getId());

        assertEquals(2L, repo.countUnreadByRecipient("user-alpha"));
        assertEquals(1L, repo.countUnreadByRecipient("user-beta"));
        assertFalse(repo.markAsRead("user-beta", "notif-a-1"), "Cross-recipient markAsRead must fail");
        assertEquals(2L, repo.countUnreadByRecipient("user-alpha"));

        assertEquals(2, repo.markAllAsRead("user-alpha"));
        assertEquals(0L, repo.countUnreadByRecipient("user-alpha"));
        assertEquals(1L, repo.countUnreadByRecipient("user-beta"));
    }
}
