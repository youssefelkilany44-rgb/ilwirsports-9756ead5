/**
 * Spec 018 Lane M — MCP + sessions fixes (D-135/215, D-216/136, D-138,
 * D-139/217, D-075). Focused unit coverage for the pure/shared helpers the
 * tools and the UI both rely on, plus source assertions where behaviour lives
 * in a browser-only module (qr-validator).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { crc16CcittFalse } from "@/lib/payment-qr-payload";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

// ---------------------------------------------------------------------------
// T010 — D-135/D-215: accept EMVCo PFI 01 AND 02; keep CRC + MY checks
// ---------------------------------------------------------------------------
describe("T010 DuitNow QR accepts PFI 01 and 02", () => {
  const buildEmvco = (pfi: "01" | "02", country = "MY") => {
    // Tag 00 (PFI, len 02) + Tag 58 (country, len 02) + Tag 63 (CRC, len 04).
    const body = `0002${pfi}5802${country}6304`;
    return body + crc16CcittFalse(body);
  };

  it("accepts a valid 000201 (EMVCo) payload", async () => {
    const { parsePaymentQrPayload } = await import("@/lib/payment-qr-payload");
    const r = parsePaymentQrPayload(buildEmvco("01"));
    expect(r.ok, JSON.stringify(r)).toBe(true);
    if (r.ok && r.kind === "emvco") expect(r.countryCode).toBe("MY");
  });

  it("accepts a valid 000202 (PayNet DuitNow v1.5) payload", async () => {
    const { parsePaymentQrPayload } = await import("@/lib/payment-qr-payload");
    const r = parsePaymentQrPayload(buildEmvco("02"));
    expect(r.ok, JSON.stringify(r)).toBe(true);
  });

  it("still rejects a non-payment URL QR", async () => {
    const { parsePaymentQrPayload } = await import("@/lib/payment-qr-payload");
    const r = parsePaymentQrPayload("https://notabank.example.org/pay/123");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe("not_payment_qr");
  });

  it("still rejects a payload with a bad CRC", async () => {
    const { parsePaymentQrPayload } = await import("@/lib/payment-qr-payload");
    const good = buildEmvco("02");
    const flipped = good.slice(0, -1) + (good.slice(-1) === "0" ? "1" : "0");
    const r = parsePaymentQrPayload(flipped);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe("bad_crc");
  });

  it("still rejects a non-Malaysian EMVCo payload", async () => {
    const { parsePaymentQrPayload } = await import("@/lib/payment-qr-payload");
    const r = parsePaymentQrPayload(buildEmvco("02", "SG"));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe("not_malaysian");
  });

  it("qr-validator accepts both PFIs (000201 and 000202)", () => {
    const src = read("src/lib/qr-validator.ts");
    expect(src).toMatch(/\/\^00020\[12\]\//);
    expect(src).not.toContain("0002010[12]");
  });
});

// ---------------------------------------------------------------------------
// T011 — D-216/D-136: a vision-only guess is never a decoded QR
// ---------------------------------------------------------------------------
describe("T011 a vision-model guess is rejected", () => {
  it("rejects a vision 'read' even when it looks like a real payment URL", async () => {
    const { rejectVisionOnly } = await import("@/lib/payment-qr-verify.server");
    const r = rejectVisionOnly("vision", "https://maps.google.com/?q=duitnow");
    expect(r?.ok).toBe(false);
    expect(r?.code).toBe("qr_unreadable");
    expect(r?.reason).toMatch(/sharper|cropped/i);
  });

  it("rejects a vision 'read' even when it looks like a valid EMVCo payload", async () => {
    const { rejectVisionOnly } = await import("@/lib/payment-qr-verify.server");
    const r = rejectVisionOnly("vision", "0002015802MY6304ABCD");
    expect(r?.code).toBe("qr_unreadable");
  });

  it("passes a real jsQR decode through (no rejection)", async () => {
    const { rejectVisionOnly } = await import("@/lib/payment-qr-verify.server");
    expect(rejectVisionOnly("jsqr", "0002015802MY6304ABCD")).toBeNull();
  });

  it("reports qr_not_found when nothing decoded", async () => {
    const { rejectVisionOnly } = await import("@/lib/payment-qr-verify.server");
    expect(rejectVisionOnly("vision", null)?.code).toBe("qr_not_found");
    expect(rejectVisionOnly("jsqr", null)?.code).toBe("qr_not_found");
  });

  it("the verify pipeline guards on decodedBy before parsing", () => {
    const src = read("src/lib/payment-qr-verify.server.ts");
    const guard = src.indexOf("rejectVisionOnly(decodedBy, raw)");
    const parse = src.indexOf("parsePaymentQrPayload(raw)");
    expect(guard).toBeGreaterThanOrEqual(0);
    expect(guard).toBeLessThan(parse);
  });
});

// ---------------------------------------------------------------------------
// T012 — D-138: bare local times are Asia/Kuala_Lumpur (+08:00)
// ---------------------------------------------------------------------------
describe("T012 session times normalise to Malaysia time", () => {
  it("reads a naive local time as MYT (+8h)", async () => {
    const { toMalaysiaIso } = await import("@/lib/format-datetime");
    expect(toMalaysiaIso("2026-10-09T21:30")).toBe("2026-10-09T13:30:00.000Z");
  });

  it("respects an explicit +08:00 offset", async () => {
    const { toMalaysiaIso } = await import("@/lib/format-datetime");
    expect(toMalaysiaIso("2026-10-09T21:30+08:00")).toBe("2026-10-09T13:30:00.000Z");
  });

  it("leaves an explicit Z unchanged", async () => {
    const { toMalaysiaIso } = await import("@/lib/format-datetime");
    expect(toMalaysiaIso("2026-10-09T21:30Z")).toBe("2026-10-09T21:30:00.000Z");
  });

  it("host_create_session and host_edit_session share the helper", () => {
    expect(read("src/lib/mcp/tools/host-create-session.ts")).toContain("toMalaysiaIso");
    expect(read("src/lib/session-host-ops.server.ts")).toContain("toMalaysiaIso(p.start_at)");
  });
});

// ---------------------------------------------------------------------------
// T013 — D-139/D-217: MCP-created sessions get a slug
// ---------------------------------------------------------------------------
function fakeSlugClient(existing: string[] = []) {
  const updates: any[] = [];
  const taken = new Set(existing);
  const client: any = {
    updates,
    from: () => {
      let candidate = "";
      const b: any = {
        select: () => b,
        ilike: (_c: string, c: string) => ((candidate = c), b),
        neq: () => b,
        maybeSingle: () => Promise.resolve({ data: taken.has(candidate) ? { id: "other" } : null, error: null }),
        update: (payload: any) => (updates.push(payload), b),
        eq: () => b,
        then: (res: any) => Promise.resolve({ data: null, error: null }).then(res),
      };
      return b;
    },
  };
  return client;
}

describe("T013 sessions get a slug from the shared helper", () => {
  it("generates a slug when the row has none and persists it", async () => {
    const { ensureSessionSlug } = await import("@/lib/slug");
    const client = fakeSlugClient();
    const slug = await ensureSessionSlug(client, { id: "s1", title: "Friday Futsal", slug: null });
    expect(slug).toBe("friday-futsal");
    expect(client.updates[0].slug).toBe("friday-futsal");
  });

  it("disambiguates a taken slug", async () => {
    const { ensureSessionSlug } = await import("@/lib/slug");
    const client = fakeSlugClient(["taken-slug"]);
    const slug = await ensureSessionSlug(client, { id: "s2", title: "Taken Slug", slug: null });
    expect(slug).not.toBe("taken-slug");
    expect(slug?.startsWith("taken-slug-")).toBe(true);
  });

  it("is a no-op when the session already has a slug", async () => {
    const { ensureSessionSlug } = await import("@/lib/slug");
    const client = fakeSlugClient();
    const slug = await ensureSessionSlug(client, { id: "s3", title: "X", slug: "keep-me" });
    expect(slug).toBe("keep-me");
    expect(client.updates).toHaveLength(0);
  });

  it("createSessionCore assigns the slug for MCP-created rows", () => {
    const src = read("src/lib/sessions.functions.ts");
    expect(src).toContain("ensureSessionSlug");
    const call = src.indexOf("ensureSessionSlug(supabaseAdmin");
    expect(call).toBeGreaterThanOrEqual(0);
  });
});

// ---------------------------------------------------------------------------
// T015 — D-075: one shared delete eligibility rule for MCP and UI
// ---------------------------------------------------------------------------
function fakeDeleteClient(tables: Record<string, any[]>) {
  return {
    from: (table: string) => {
      const filters: Array<(r: any) => boolean> = [];
      const b: any = {
        select: () => b,
        eq: (c: string, v: any) => (filters.push((r) => r[c] === v), b),
        neq: (c: string, v: any) => (filters.push((r) => r[c] !== v), b),
        maybeSingle: () => {
          const rows = (tables[table] ?? []).filter((r) => filters.every((f) => f(r)));
          return Promise.resolve({ data: rows[0] ?? null, error: null });
        },
        then: (res: any) => {
          const rows = (tables[table] ?? []).filter((r) => filters.every((f) => f(r)));
          return Promise.resolve({ data: null, error: null, count: rows.length }).then(res);
        },
      };
      return b;
    },
  };
}

describe("T015 shared delete eligibility", () => {
  const future = new Date(Date.now() + 3 * 86_400_000).toISOString();
  const past = new Date(Date.now() - 86_400_000).toISOString();
  const base = { id: "s1", host_id: "host-1", start_at: future };

  it("authority: host or admin only", async () => {
    const { canDeleteSession } = await import("@/lib/session-host-ops.server");
    expect(canDeleteSession({ callerUserId: "host-1", hostId: "host-1", isAdmin: false })).toBe(true);
    expect(canDeleteSession({ callerUserId: "admin-9", hostId: "host-1", isAdmin: true })).toBe(true);
    expect(canDeleteSession({ callerUserId: "stranger", hostId: "host-1", isAdmin: false })).toBe(false);
  });

  it("an empty future session is deletable", async () => {
    const { checkSessionDeletable } = await import("@/lib/session-host-ops.server");
    const r = await checkSessionDeletable(fakeDeleteClient({ sessions: [{ id: "s1", flex_match_id: null }] }), base);
    expect(r.ok && r.deletable, JSON.stringify(r)).toBe(true);
  });

  it("other participants block deletion", async () => {
    const { checkSessionDeletable } = await import("@/lib/session-host-ops.server");
    const sb = fakeDeleteClient({
      sessions: [{ id: "s1", flex_match_id: null }],
      session_participants: [
        { id: "a", session_id: "s1", user_id: "host-1" },
        { id: "b", session_id: "s1", user_id: "player-2" },
      ],
    });
    const r = await checkSessionDeletable(sb, base);
    expect(r.ok && r.deletable).toBe(false);
    if (r.ok) expect(r.blockers).toContain("other_participants");
  });

  it("a started session is not deletable", async () => {
    const { checkSessionDeletable } = await import("@/lib/session-host-ops.server");
    const r = await checkSessionDeletable(
      fakeDeleteClient({ sessions: [{ id: "s1", flex_match_id: null }] }),
      { ...base, start_at: past },
    );
    expect(r.ok && r.deletable).toBe(false);
    if (r.ok) expect(r.blockers).toContain("already_started");
  });

  it("a flex-linked session is not deletable", async () => {
    const { checkSessionDeletable } = await import("@/lib/session-host-ops.server");
    const r = await checkSessionDeletable(
      fakeDeleteClient({ sessions: [{ id: "s1", flex_match_id: "fm-1" }] }),
      base,
    );
    expect(r.ok && r.deletable).toBe(false);
    if (r.ok) expect(r.blockers).toContain("flex_match_link");
  });

  it("MCP tool and UI server fns both use the shared rule", () => {
    const ops = read("src/lib/session-host-ops.server.ts");
    expect(ops).toContain("export function canDeleteSession");
    expect(ops).toContain("export async function checkSessionDeletable");
    expect(ops).toContain("checkSessionDeletable(sb, session)");
    const fns = read("src/lib/session-manage.functions.ts");
    expect(fns).toContain("canDeleteSession");
    expect(fns).toContain("checkSessionDeletable");
    const ui = read("src/components/sessions/ManageSessionSheet.tsx");
    expect(ui).toContain("getSessionDeleteEligibility");
    expect(ui).toContain("deleteSessionForever");
  });
});
