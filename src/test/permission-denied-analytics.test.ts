import { describe, it, expect, vi, beforeEach } from "vitest";

const trackMock = vi.fn();
vi.mock("@/lib/analytics", () => ({
  track: (...args: unknown[]) => trackMock(...args),
}));

import { trackPermissionDenied } from "@/lib/permission-denied-analytics";

function pgErr(message: string, code = "42501") {
  return Object.assign(new Error(message), { code });
}

beforeEach(() => {
  trackMock.mockClear();
});

const PAYLOAD_SCHEMA = {
  event: "data_error.permission_denied",
  required: ["code", "intent", "resource", "route"],
  allowedCodes: ["PERMISSION_DENIED", "UNAUTHENTICATED"] as const,
  allowedIntents: [
    "login",
    "join-club",
    "host-only",
    "contact-support",
    "back",
  ] as const,
};

// Strings that should never appear in payload values.
const SENSITIVE_PATTERNS: RegExp[] = [
  /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/, // JWT
  /bearer\s+[A-Za-z0-9._-]{16,}/i,
  /sk_[A-Za-z0-9]{16,}/,
  /password[=:]\s*\S+/i,
  /authorization[=:]\s*\S+/i,
  /postgres:\/\/[^\s]+/i,
];

function assertNoSensitive(payload: Record<string, unknown>) {
  const blob = JSON.stringify(payload);
  for (const re of SENSITIVE_PATTERNS) expect(blob).not.toMatch(re);
}

describe("trackPermissionDenied — payload schema", () => {
  it("emits the canonical event name", () => {
    trackPermissionDenied(pgErr("permission denied for table x"), { route: "/r" });
    expect(trackMock).toHaveBeenCalledTimes(1);
    expect(trackMock.mock.calls[0][0]).toBe(PAYLOAD_SCHEMA.event);
  });

  it.each([
    ["User must be authenticated", "UNAUTHENTICATED", "login"],
    ["User must be a member of this club", "PERMISSION_DENIED", "join-club"],
    ["Only host can cancel this session", "PERMISSION_DENIED", "host-only"],
    ["permission denied for table sessions", "PERMISSION_DENIED", "contact-support"],
  ])("maps %j → code=%s intent=%s", (raw, code, intent) => {
    trackPermissionDenied(pgErr(raw), { route: "/sessions/abc", resource: "session" });
    const props = trackMock.mock.calls[0][1] as Record<string, unknown>;
    expect(props.code).toBe(code);
    expect(props.intent).toBe(intent);
    expect(props.resource).toBe("session");
    expect(props.route).toBe("/sessions/abc");
    for (const k of PAYLOAD_SCHEMA.required) expect(props).toHaveProperty(k);
    expect(PAYLOAD_SCHEMA.allowedCodes).toContain(props.code as any);
    expect(PAYLOAD_SCHEMA.allowedIntents).toContain(props.intent as any);
  });

  it("does not emit for non permission-denied errors", () => {
    trackPermissionDenied(new Error("network timeout"), { route: "/r" });
    expect(trackMock).not.toHaveBeenCalled();
  });

  it("never leaks token-like or sensitive values in payload", () => {
    const err = pgErr(
      "permission denied; bearer eyJabcdefghij.klmnopqrstu.vwxyz1234567890abcd; password=hunter2; sk_live_abcdef0123456789",
    );
    trackPermissionDenied(err, { route: "/sessions/x?token=eyJabcdefghij.klmnopqrstu.vwxyz1234567890" });
    // 4 calls allowed (one event) — analytics layer is responsible for redaction
    // upstream, but the dedicated payload MUST not contain raw error text.
    const props = trackMock.mock.calls[0][1] as Record<string, unknown>;
    assertNoSensitive(props);
    // Specifically: the payload schema does not contain `rawMessage` or `stack`.
    expect(props).not.toHaveProperty("rawMessage");
    expect(props).not.toHaveProperty("stack");
    expect(props).not.toHaveProperty("message");
  });

  it("includes dedupe hints to prevent spam", () => {
    trackPermissionDenied(pgErr("Only host can edit"), { route: "/sessions/x" });
    const props = trackMock.mock.calls[0][1] as Record<string, unknown>;
    expect(props.__dedupe_key).toMatch(/PERMISSION_DENIED:host-only:/);
    expect(typeof props.__dedupe_ms).toBe("number");
  });
});
