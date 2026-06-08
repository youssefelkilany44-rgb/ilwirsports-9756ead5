import { describe, it, expect } from "vitest";
import {
  AUTH_BOOT_RETRY_EVENT,
  AUTH_BOOT_RETRY_SCHEMA_VERSION,
  AuthBootRetryDetailSchema,
  assertRetryPayload,
  assertRetrySequence,
  buildRetryDetail,
} from "@/lib/auth-boot-telemetry";

const ok = (attempt: number) => ({ v: AUTH_BOOT_RETRY_SCHEMA_VERSION, attempt });

describe("AUTH_BOOT_RETRY_EVENT contract", () => {
  it("uses the documented event name and version", () => {
    expect(AUTH_BOOT_RETRY_EVENT).toBe("ilwir:auth-boot-retry");
    expect(AUTH_BOOT_RETRY_SCHEMA_VERSION).toBe(1);
  });

  it("buildRetryDetail produces a valid versioned payload", () => {
    const d = buildRetryDetail(3);
    expect(d).toEqual({ v: 1, attempt: 3 });
    expect(AuthBootRetryDetailSchema.safeParse(d).success).toBe(true);
  });
});

describe("assertRetryPayload — happy path", () => {
  it("accepts a valid versioned payload", () => {
    expect(() => assertRetryPayload(ok(1), 1)).not.toThrow();
    expect(() => assertRetryPayload(ok(7), 7)).not.toThrow();
  });
});

describe("assertRetryPayload — missing / wrong-type fields", () => {
  it("rejects null / non-object payloads", () => {
    expect(() => assertRetryPayload(null, 1)).toThrow(/invalid/);
    expect(() => assertRetryPayload("nope", 1)).toThrow(/invalid/);
    expect(() => assertRetryPayload(42, 1)).toThrow(/invalid/);
  });

  it("rejects payloads missing the attempt field", () => {
    expect(() => assertRetryPayload({ v: 1 }, 1)).toThrow(/attempt/);
  });

  it("rejects payloads with wrong-type attempt", () => {
    expect(() => assertRetryPayload({ v: 1, attempt: "1" }, 1)).toThrow(/attempt/);
    expect(() => assertRetryPayload({ v: 1, attempt: 1.5 }, 1)).toThrow(/attempt/);
    expect(() => assertRetryPayload({ v: 1, attempt: 0 }, 0)).toThrow(/attempt/);
    expect(() => assertRetryPayload({ v: 1, attempt: -1 }, -1)).toThrow(/attempt/);
  });
});

describe("assertRetryPayload — schema versioning", () => {
  it("rejects a payload from a newer schema version with a clear message", () => {
    expect(() => assertRetryPayload({ v: 2, attempt: 1 }, 1)).toThrow(
      /schema version mismatch.*expects v1.*payload is v2/,
    );
  });

  it("rejects a payload from an older schema version", () => {
    expect(() => assertRetryPayload({ v: 0, attempt: 1 }, 1)).toThrow(/schema version mismatch/);
  });

  it("rejects payloads missing the version stamp", () => {
    expect(() => assertRetryPayload({ attempt: 1 }, 1)).toThrow(/v: Required|invalid/);
  });
});

describe("assertRetryPayload — extra / duplicated keys", () => {
  it("rejects payloads with unknown extra keys", () => {
    expect(() => assertRetryPayload({ ...ok(1), source: "ui" }, 1)).toThrow(
      /unrecognized|unknown|source/i,
    );
  });
});

describe("assertRetryPayload — attempt sequencing", () => {
  it("rejects when the observed attempt does not match the expected counter", () => {
    expect(() => assertRetryPayload(ok(2), 1)).toThrow(/expected 1, got 2/);
    expect(() => assertRetryPayload(ok(1), 3)).toThrow(/expected 3, got 1/);
  });
});

describe("assertRetrySequence", () => {
  it("accepts a strictly monotonic 1..n sequence", () => {
    expect(() => assertRetrySequence([ok(1), ok(2), ok(3)])).not.toThrow();
  });

  it("rejects a sequence with a gap", () => {
    expect(() => assertRetrySequence([ok(1), ok(3)])).toThrow(/expected 2, got 3/);
  });

  it("rejects a sequence with a duplicate attempt", () => {
    expect(() => assertRetrySequence([ok(1), ok(1)])).toThrow(/expected 2, got 1/);
  });

  it("rejects a sequence that starts above 1", () => {
    expect(() => assertRetrySequence([ok(2)])).toThrow(/expected 1, got 2/);
  });

  it("rejects a sequence with version drift mid-stream", () => {
    expect(() => assertRetrySequence([ok(1), { v: 2, attempt: 2 }])).toThrow(
      /schema version mismatch/,
    );
  });
});
