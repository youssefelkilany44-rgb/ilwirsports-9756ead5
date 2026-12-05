import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildRegion } from "@/lib/location";
import { resolveDiscoveryOrigin } from "@/lib/discovery-origin";

const root = join(__dirname, "..", "..");
const wizard = readFileSync(join(root, "src/routes/sessions.new.tsx"), "utf8");
const geo = readFileSync(join(root, "src/lib/geo.ts"), "utf8");
const tabs = readFileSync(join(root, "src/routes/_tabs.tsx"), "utf8");

describe("Spec036 A125-A129: session QR and GPS regressions", () => {
  it("split fee information is a labelled group, not a wrapping HTML label activating the hidden file input", () => {
    expect(wizard).toContain('t("sessions.create.pricing.splitPackage") : t("sessions.create.pricing.feeLabel")} asGroup>');
    expect(wizard).toContain('const Wrapper: "div" | "label" = asGroup ? "div" : "label"');
    const review = wizard.slice(wizard.indexOf('data-testid="split-halves-fee-tier-review"'), wizard.indexOf('sessions.create.pricing.editNote'));
    expect(review).toContain('role="listitem"');
    expect(review).not.toContain('onClick=');
    expect(review).not.toContain('<button');
    expect(review).toContain("cursor-default");
  });

  it("paid split flow still uses one reusable QR and no duplicate fixed-price editor", () => {
    const splitBlock = wizard.slice(wizard.indexOf('data-testid="split-halves-fee-tier-review"'), wizard.indexOf('sessions.create.pricing.allFree'));
    expect(splitBlock.match(/<PaymentQrUploader/g)?.length).toBe(1);
    expect(splitBlock).toContain("requireReusableStatic");
    expect(wizard).toContain("form.fee_mode !== \"free\"");
    expect(wizard).toContain("SPLIT_HALVES_RELEASE_ENABLED && form.split_halves");
  });

  it("the actual uploaded QR PNG is verified a second time with the same payload and authenticated owner ID", () => {
    expect(wizard).toContain("prepareServerReadableQr(f, result.payload)");
    expect(wizard).toContain("rescanned.payload !== expectedPayload");
    expect(wizard).toContain('canvas.toBlob(resolve, "image/png")');
    expect(wizard).toContain("supabase.auth.getUser()");
    expect(wizard).not.toContain('getClientUserId() ?? "anon"');
    expect(wizard).toContain('upload(path, prepared, { contentType: "image/png"');
    const attemptedReplacement = wizard.slice(
      wizard.indexOf("const serverCheck = await checkUploadedQr"),
      wizard.indexOf("lastCheckedUrlRef.current = signed.signedUrl"),
    );
    // A failed new upload must not destroy a previously valid QR on this draft.
    expect(attemptedReplacement).not.toContain("onChange(null, false)");
  });

  it("fresh device GPS in same selected country wins over approximate capital-centre distances", () => {
    const origin = resolveDiscoveryOrigin({
      region: buildRegion("MY", "user", "Kuala Lumpur"),
      manualOverride: true, mode: "region",
      lat: 3.191, lng: 101.724, area: "Setapak",
      gpsCountry: "MY", status: "granted",
      fromCache: false, confidence: "precise",
    });
    expect(origin).toMatchObject({ source: "gps", label: "Setapak", approximate: false });
    expect(origin.lat).toBe(3.191);
  });

  it("a foreign GPS country cannot override a manually selected Malaysia region", () => {
    const origin = resolveDiscoveryOrigin({
      region: buildRegion("MY", "user", "Kuala Lumpur"),
      manualOverride: true, mode: "region",
      lat: -6.2088, lng: 106.8456, area: "Jakarta", gpsCountry: "ID",
      status: "granted", fromCache: false, confidence: "precise",
    });
    expect(origin).toMatchObject({ source: "region", label: "Kuala Lumpur", approximate: true });
  });

  it("unknown or cached GPS country does not claim precise distances", () => {
    for (const [gpsCountry, fromCache] of [[null, false], ["MY", true]] as const) {
      const origin = resolveDiscoveryOrigin({
        region: buildRegion("MY", "user", "Kuala Lumpur"), manualOverride: true, mode: "region",
        lat: 3.191, lng: 101.724, area: "Setapak", gpsCountry,
        status: "granted", fromCache, confidence: fromCache ? "cached" : "approximate",
      });
      expect(origin.source).toBe("region");
    }
  });

  it("reported accuracy, not high-accuracy request mode, determines the precision badge", () => {
    expect(geo).toContain('confidence: acc != null && acc <= 100 ? "precise" : "approximate"');
    expect(geo).toContain("countryCode: location.countryCode");
    expect(tabs).toContain('window.addEventListener("focus", refreshOnReturn)');
    expect(tabs).toContain('permission.state !== "granted"');
  });
});
