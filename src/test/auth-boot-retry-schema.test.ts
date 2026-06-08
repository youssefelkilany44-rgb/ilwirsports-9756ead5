import { describe, it, expect } from "vitest";
import {
  AUTH_BOOT_RETRY_EVENT,
  AuthBootRetryDetailSchema,
  assertRetryPayload,
  assertRetrySequence,
} from "@/lib/auth-boot-telemetry";

describe("AUTH_BOOT_RETRY_EVENT contract", () => {
  it("uses the documented event name", () => {
    expect(AUTH_BOOT_RETRY_EVENT).toBe("ilwir:auth-boot-retry");
  });
});

describe("assertRetryPayload — happy path", () => {
  it("accepts a valid payload with the expected attempt", () => {
    expect(() => assertRetryPayload({ attempt: 1 }, 1)).not.toThrow();
    expect(() => assertRetryPayload({ attempt: 7 }, 7)).not.toThrow();
  });
});

describe("assertRetryPayload — missing / wrong-type fields", () => {
  it("rejects null / non-object payloads", () => {
    expect(() => assertRetryPayload(null, 1)).toThrow(/invalid/);
    expect(() => assertRetryPayload("nope", 1)).toThrow(/invalid/);
    expect(() => assertRetryPayload(42, 1)).toThrow(/invalid/);
  });

  it("rejects payloads missing the attempt field", () => {
    expect(() => assertRetryPayload({}, 1)).toThrow(/attempt/);
  });

  it("rejects payloads with wrong-type attempt", () => {
    expect(() => assertRetryPayload({ attempt: "1" }, 1)).toThrow(/attempt/);
    expect(() => assertRetryPayload({ attempt: 1.5 }, 1)).toThrow(/attempt/);
    expect(() => assertRetryPayload({ attempt: 0 }, 0)).toThrow(/attempt/);
    expect(() => assertRetryPayload({ attempt: -1 }, -1)).toThrow(/attempt/);
  });
});

describe("assertRetryPayload — extra / duplicated keys", () => {
  it("rejects payloads with unknown extra keys", () => {
    expect(() => assertRetryPayload({ attempt: 1, source: "ui" }, 1)).toThrow(
      /unrecognized|unknown|source/i,
    );
  });

  it("schema.strict() flags duplicate-shape payloads (same field via different cast paths)", () => {
    // Simulate a payload constructed by merging two sources that both
    // contributed `attempt` — the merge yields a single key but with
    // an extra companion that drift would smuggle in.
    const merged = Object.assign({}, { attempt: 1 }, { attempt: 1, retryCount: 1 });
    const parsed = AuthBootRetryDetailSchema.safeParse(merged);
    expect(parsed.success).toBe(false);
  });
});

describe("assertRetryPayload — attempt sequencing", () => {
  it("rejects when the observed attempt does not match the expected counter", () => {
    expect(() => assertRetryPayload({ attempt: 2 }, 1)).toThrow(/expected 1, got 2/);
    expect(() => assertRetryPayload({ attempt: 1 }, 3)).toThrow(/expected 3, got 1/);
  });
});

describe("assertRetrySequence", () => {
  it("accepts a strictly monotonic 1..n sequence", () => {
    expect(() => assertRetrySequence([{ attempt: 1 }, { attempt: 2 }, { attempt: 3 }])).not.toThrow();
  });

  it("rejects a sequence with a gap", () => {
    expect(() => assertRetrySequence([{ attempt: 1 }, { attempt: 3 }])).toThrow(
      /expected 2, got 3/,
    );
  });

  it("rejects a sequence with a duplicate attempt", () => {
    expect(() => assertRetrySequence([{ attempt: 1 }, { attempt: 1 }])).toThrow(
      /expected 2, got 1/,
    );
  });

  it("rejects a sequence that starts above 1", () => {
    expect(() => assertRetrySequence([{ attempt: 2 }])).toThrow(/expected 1, got 2/);
  });
});
