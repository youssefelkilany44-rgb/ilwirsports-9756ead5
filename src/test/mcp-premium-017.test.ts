/**
 * Spec 017 — premium MCP connector: guided session creation, payment QR,
 * payment console, promo codes, product media, Mapbox geocoding.
 */
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

/** Build a syntactically valid EMVCo payload with a correct CRC. */
async function emv(fields: Array<[string, string]>) {
  const { crc16CcittFalse } = await import("@/lib/payment-qr-payload");
  const body = fields.map(([id, v]) => `${id}${String(v.length).padStart(2, "0")}${v}`).join("") + "6304";
  return body + crc16CcittFalse(body);
}

describe("FR-017-22 payment QR payload validation", () => {
  it("CRC-16/CCITT-FALSE matches the standard check value", async () => {
    const { crc16CcittFalse } = await import("@/lib/payment-qr-payload");
    expect(crc16CcittFalse("123456789")).toBe("29B1");
  });

  it("accepts a valid DuitNow EMVCo QR and reads the merchant", async () => {
    const { parsePaymentQrPayload } = await import("@/lib/payment-qr-payload");
    const p = await emv([
      ["00", "01"],
      ["01", "11"],
      ["26", "0012MY.COM.PAYNET01088888888"],
      ["52", "7941"],
      ["53", "458"],
      ["58", "MY"],
      ["59", "ILWIR FUTSAL"],
      ["60", "KUALA LUMPUR"],
    ]);
    const r = parsePaymentQrPayload(p);
    expect(r.ok).toBe(true);
    if (r.ok && r.kind === "emvco") {
      expect(r.isDuitNow).toBe(true);
      expect(r.merchantName).toBe("ILWIR FUTSAL");
      expect(r.countryCode).toBe("MY");
    }
  });

  it("rejects a tampered QR (bad checksum)", async () => {
    const { parsePaymentQrPayload } = await import("@/lib/payment-qr-payload");
    const good = await emv([["00", "01"], ["58", "MY"], ["59", "ILWIR FUTSAL"]]);
    const tampered = good.replace("ILWIR FUTSAL", "EVIL FUTSALS");
    expect(parsePaymentQrPayload(tampered)).toMatchObject({ ok: false, code: "bad_crc" });
  });

  it("rejects non-Malaysian, test and random payloads", async () => {
    const { parsePaymentQrPayload } = await import("@/lib/payment-qr-payload");
    const sg = await emv([["00", "01"], ["58", "SG"], ["59", "SHOP"]]);
    expect(parsePaymentQrPayload(sg)).toMatchObject({ ok: false, code: "not_malaysian" });
    expect(parsePaymentQrPayload("https://example.com/pay")).toMatchObject({ ok: false, code: "test_or_fake" });
    expect(parsePaymentQrPayload("hello world")).toMatchObject({ ok: false, code: "not_payment_qr" });
    expect(parsePaymentQrPayload("https://random-site.io/x")).toMatchObject({ ok: false, code: "not_payment_qr" });
    expect(parsePaymentQrPayload("")).toMatchObject({ ok: false, code: "empty" });
  });

  it("accepts known Malaysian payment links", async () => {
    const { parsePaymentQrPayload } = await import("@/lib/payment-qr-payload");
    expect(parsePaymentQrPayload("https://payment.tngdigital.com.my/sc/abc123")).toMatchObject({ ok: true, kind: "payment_url" });
  });
});

describe("FR-017-21 venue search prefers Mapbox (Lovable connector), falls back to OSM", () => {
  it("uses the connector gateway when linked and returns maps links", async () => {
    vi.resetModules();
    process.env.LOVABLE_API_KEY = "lk";
    process.env.MAPBOX_API_KEY = "conn";
    const fetchSpy = vi.fn(async (url: string, init: any) => {
      expect(url).toContain("https://connector-gateway.lovable.dev/mapbox/search/geocode/v6/forward");
      expect(init.headers["X-Connection-Api-Key"]).toBe("conn");
      return new Response(
        JSON.stringify({
          features: [
            {
              geometry: { coordinates: [101.69, 3.05] },
              properties: {
                name: "Arena Futsal Bukit Jalil",
                full_address: "Jalan Jalil, Bukit Jalil, KL",
                context: { place: { name: "Kuala Lumpur" }, country: { country_code: "my" } },
              },
            },
          ],
        }),
        { status: 200 },
      );
    });
    const real = globalThis.fetch;
    globalThis.fetch = fetchSpy as any;
    try {
      const { searchPlaces } = await import("@/lib/geocode.server");
      const r = await searchPlaces("arena futsal bukit jalil");
      expect(r.provider).toBe("mapbox");
      expect(r.hits[0]).toMatchObject({ name: "Arena Futsal Bukit Jalil", country: "MY", source: "mapbox" });
      expect(r.hits[0].maps_url).toContain("google.com/maps");
    } finally {
      globalThis.fetch = real;
      delete process.env.MAPBOX_API_KEY;
    }
  });

  it("falls back to OSM when Mapbox is not linked", async () => {
    vi.resetModules();
    delete process.env.MAPBOX_API_KEY;
    const real = globalThis.fetch;
    globalThis.fetch = (async (url: string) => {
      expect(String(url)).toContain("photon.komoot.io");
      return new Response(
        JSON.stringify({ features: [{ geometry: { coordinates: [101.7, 3.1] }, properties: { name: "Court X", countrycode: "MY", city: "KL" } }] }),
        { status: 200 },
      );
    }) as any;
    try {
      const { searchPlaces } = await import("@/lib/geocode.server");
      const r = await searchPlaces("court x");
      expect(r.provider).toBe("osm");
      expect(r.hits).toHaveLength(1);
    } finally {
      globalThis.fetch = real;
    }
  });
});

describe("FR-017-20 guided session creation", () => {
  const src = read("src/lib/mcp/tools/host-create-session.ts");
  it("refuses a paid session without a verified QR and uses a confirm token", () => {
    expect(read("src/lib/session-create-guide.ts")).toContain('field: "payment_qr_url"');
    expect(src).toContain('"payment_qr_unverified"');
    expect(src).toContain("issueConfirmToken");
    expect(src).toContain("redeemConfirmTokens");
  });
  it("binds the token to the caller and the exact fields", () => {
    // Whitespace-normalised: the call is multi-line and also binds the lineup and the
    // WhatsApp link digest, so the assertion is stronger than a single-line match.
    expect(src.replace(/\s+/g, " ")).toContain(
      'fingerprintConfirmState({ actor: userId, action: "host_create_session", payload, lineup, hostSeat: hostNeedsSpot ? { team_index: input.host_team_index, slot: input.host_slot_key } : null, whatsapp: digestUrl(whatsappUrl), })',
    );
  });
  it("creates through the SAME core as the app wizard, with the user's own client", () => {
    expect(src).toContain("createSessionCore(sb, userId, payload");
    expect(src).toContain("supabaseForUser(ctx)");
    expect(read("src/lib/sessions.functions.ts")).toContain("return createSessionCore(supabase, userId, data);");
  });
  it("venue search asks the user to confirm the location", () => {
    expect(read("src/lib/mcp/tools/host-search-venue.ts")).toContain("Is this the location?");
  });
});

describe("FR-017-23 payment console stays host-or-admin and audited", () => {
  const ops = read("src/lib/session-payment-ops.server.ts");
  it("every op goes through requireSessionHost", () => {
    const exportedOps = (ops.match(/export async function /g) ?? []).length;
    expect(exportedOps).toBe(5);
    expect((ops.match(/requireSessionHost\(ctx,/g) ?? []).length).toBe(exportedOps);
  });
  it("only accepts QRs from the private manual-payments bucket and keeps fee⇔QR rule", () => {
    expect(ops).toContain("manual-payments");
    expect(ops).toContain("checkSessionPaymentPatch(");
  });
  it("rejections need a reason; approvals confirm the participant", () => {
    expect(ops).toContain('"reason_required"');
    expect(ops).toContain("confirmed_at: now, last_payment_id: pay.id");
  });
});

describe("FR-017-30/31 store marketing + media", () => {
  it("promo codes publish only with explicit confirm", () => {
    const s = read("src/lib/mcp/tools/store-manage-promo-code.ts");
    expect(s).toContain('const requestedLive = input.status === "published"');
    expect(s).toContain("verifyConfirmToken");
    expect(s).toContain("redeemConfirmTokens");
    expect(s).toContain("OWNER_ROLES");
  });
  it("a live product never loses its last photo", () => {
    const s = read("src/lib/mcp/tools/store-manage-product-media.ts");
    expect(s).toContain('"last_live_image"');
  });
});
