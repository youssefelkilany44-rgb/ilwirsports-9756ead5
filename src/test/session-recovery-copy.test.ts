import { describe, it, expect } from "vitest";
import {
  sessionRecoveryCopy,
  type SessionRecoveryKind,
} from "@/components/sessions/SessionDetailParts";
import { translate } from "@/lib/i18n";

const ALL_KINDS: SessionRecoveryKind[] = [
  "NOT_FOUND",
  "OFFLINE",
  "RETRYABLE_ERROR",
  "TERMINAL_ERROR",
  "AUTH_REQUIRED",
  "PRIVATE_OR_INVITE_REQUIRED",
];

/**
 * Vocabulary that must never reach a player. If any of these ever appear
 * in recovery copy it means a backend string, a transport detail or a
 * debug identifier has leaked into the UI.
 */
const FORBIDDEN_VOCABULARY = [
  "postgrest",
  "supabase",
  "pgrst",
  "rls",
  "row-level",
  "sql",
  "jwt",
  "token",
  "401",
  "403",
  "404",
  "500",
  "undefined",
  "null",
  "error:",
  "exception",
  "stack",
  "query_failed",
  "service_failed",
  "config_missing",
  "uuid",
];


/** Copy fields are i18n keys since the AR polish pass; resolve against English. */
const en = (key: string) => (key ? translate("en", key) : key);

describe("sessionRecoveryCopy", () => {
  it("returns complete copy for every classifier kind", () => {
    for (const kind of ALL_KINDS) {
      const copy = sessionRecoveryCopy(kind);
      expect(copy.eyebrow.length, kind).toBeGreaterThan(0);
      expect(copy.title.length, kind).toBeGreaterThan(0);
      expect(copy.body.length, kind).toBeGreaterThan(0);
      // Headlines stay scannable on a 320px screen.
      expect(copy.title.length, kind).toBeLessThanOrEqual(48);
    }
  });

  it("never leaks backend, transport or debug vocabulary", () => {
    for (const kind of ALL_KINDS) {
      const copy = sessionRecoveryCopy(kind);
      const haystack = `${copy.eyebrow} ${copy.title} ${copy.body} ${copy.primaryLabel}`.toLowerCase();
      for (const banned of FORBIDDEN_VOCABULARY) {
        expect(haystack.includes(banned), `${kind} must not mention "${banned}"`).toBe(false);
      }
    }
  });

  it("offers retry only where retrying can actually succeed", () => {
    expect(sessionRecoveryCopy("OFFLINE").primary).toBe("retry");
    expect(sessionRecoveryCopy("RETRYABLE_ERROR").primary).toBe("retry");
    // Retrying a missing, terminal, unauthenticated or private session is
    // theatre: the same answer comes back.
    expect(sessionRecoveryCopy("NOT_FOUND").primary).not.toBe("retry");
    expect(sessionRecoveryCopy("TERMINAL_ERROR").primary).not.toBe("retry");
    expect(sessionRecoveryCopy("AUTH_REQUIRED").primary).not.toBe("retry");
    expect(sessionRecoveryCopy("PRIVATE_OR_INVITE_REQUIRED").primary).not.toBe("retry");
  });

  it("routes AUTH_REQUIRED to sign-in and nothing else", () => {
    const authKinds = ALL_KINDS.filter((k) => sessionRecoveryCopy(k).primary === "signIn");
    expect(authKinds).toEqual(["AUTH_REQUIRED"]);
  });

  it("never blames the player for a backend failure", () => {
    for (const kind of ["RETRYABLE_ERROR", "TERMINAL_ERROR", "OFFLINE"] as const) {
      const copy = sessionRecoveryCopy(kind);
      expect(`${en(copy.title)} ${en(copy.body)}`.toLowerCase()).not.toContain("your fault");
    }
    // The retryable state states ownership explicitly.
    expect(en(sessionRecoveryCopy("RETRYABLE_ERROR").body).toLowerCase()).toContain("our side");
  });

  it("never presents an unknown or failed state as a denial", () => {
    // T085 invariant at the copy layer: only the state that positively
    // established invite-gating may use invite language.
    for (const kind of ALL_KINDS) {
      if (kind === "PRIVATE_OR_INVITE_REQUIRED") continue;
      const copy = sessionRecoveryCopy(kind);
      const haystack = `${en(copy.eyebrow)} ${en(copy.title)} ${en(copy.body)}`.toLowerCase();
      expect(haystack.includes("invite"), `${kind} must not claim invite-gating`).toBe(false);
      expect(haystack.includes("private"), `${kind} must not claim privacy denial`).toBe(false);
    }
    expect(en(sessionRecoveryCopy("PRIVATE_OR_INVITE_REQUIRED").body).toLowerCase()).toContain(
      "invite",
    );
  });

  it("escalates to assistive technology only for genuine failures", () => {
    expect(sessionRecoveryCopy("RETRYABLE_ERROR").live).toBe("assertive");
    expect(sessionRecoveryCopy("TERMINAL_ERROR").live).toBe("assertive");
    // An absent or gated session is information, not an interruption.
    expect(sessionRecoveryCopy("NOT_FOUND").live).toBe("polite");
    expect(sessionRecoveryCopy("AUTH_REQUIRED").live).toBe("polite");
    expect(sessionRecoveryCopy("PRIVATE_OR_INVITE_REQUIRED").live).toBe("polite");
  });

  it("always labels a primary affordance when one exists", () => {
    for (const kind of ALL_KINDS) {
      const copy = sessionRecoveryCopy(kind);
      if (copy.primary === "none") {
        expect(copy.primaryLabel, kind).toBe("");
      } else {
        expect(copy.primaryLabel.length, kind).toBeGreaterThan(0);
      }
    }
  });
});
