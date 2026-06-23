import { describe, it, expect } from "vitest";
import {
  isClubNotification,
  isSessionNotification,
  matchesFilter,
  CLUB_NOTIFICATION_KINDS,
} from "@/lib/notifications-filter";

describe("notifications-filter", () => {
  describe("isClubNotification", () => {
    it("matches every documented club kind", () => {
      for (const kind of CLUB_NOTIFICATION_KINDS) {
        expect(isClubNotification(kind)).toBe(true);
      }
    });

    it("matches any club_* prefixed type (forward-compat)", () => {
      expect(isClubNotification("club_some_future_kind")).toBe(true);
    });

    it("rejects unrelated types", () => {
      expect(isClubNotification("session_started")).toBe(false);
      expect(isClubNotification("achievement")).toBe(false);
      expect(isClubNotification(null)).toBe(false);
      expect(isClubNotification(undefined)).toBe(false);
      expect(isClubNotification("")).toBe(false);
    });
  });

  describe("isSessionNotification", () => {
    it("matches session_* prefix", () => {
      expect(isSessionNotification("session_started")).toBe(true);
      expect(isSessionNotification("session_chat_message")).toBe(true);
    });
    it("rejects non-session", () => {
      expect(isSessionNotification("club_join_pending")).toBe(false);
      expect(isSessionNotification(null)).toBe(false);
    });
  });

  describe("matchesFilter", () => {
    it("'all' always matches", () => {
      expect(matchesFilter("club_join_pending", "all")).toBe(true);
      expect(matchesFilter(null, "all")).toBe(true);
    });

    it("'clubs' matches only club notifications", () => {
      expect(matchesFilter("club_join_pending", "clubs")).toBe(true);
      expect(matchesFilter("club_renewal_due", "clubs")).toBe(true);
      expect(matchesFilter("session_started", "clubs")).toBe(false);
      expect(matchesFilter("achievement", "clubs")).toBe(false);
    });

    it("'sessions' matches only session notifications", () => {
      expect(matchesFilter("session_started", "sessions")).toBe(true);
      expect(matchesFilter("club_join_pending", "sessions")).toBe(false);
    });

    it("'other' excludes both club and session", () => {
      expect(matchesFilter("achievement", "other")).toBe(true);
      expect(matchesFilter("verification_earned", "other")).toBe(true);
      expect(matchesFilter("club_join_pending", "other")).toBe(false);
      expect(matchesFilter("session_started", "other")).toBe(false);
    });
  });
});
