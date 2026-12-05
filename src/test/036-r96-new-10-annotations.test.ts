import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { mayChangeUnsettledPayment, shouldOfferPaymentChoices } from "@/lib/payment-rechoice";
import { withSplitHalvesWhatsAppDetails } from "@/lib/sessions/split-halves-whatsapp-share";
import type { SplitHalvesConfig } from "@/lib/sessions/split-halves";

const src = (path: string) => readFileSync(path, "utf8");
const stage = src("src/components/sessions/CinematicPaymentStage.tsx");
const route = src("src/routes/sessions.$sessionId.tsx");
const map = src("src/routes/sessions.map.tsx");
const home = src("src/routes/_tabs.index.tsx");
const homeDiscover = src("src/components/LiveNearYou.tsx");

const config: SplitHalvesConfig = {
  enabled: true, currency: "MYR", halves_count: 2, segment_minutes_note: 25,
  tiers: [{ halves: 1, price_cents: 1200 }, { halves: 2, price_cents: 1800 }],
};

describe("Spec036 R96 A147–A156: new owner 10 annotated journeys", () => {
  it("rejoining with a prior pending claim offers both methods instead of a false new payment", () => {
    expect(shouldOfferPaymentChoices(null, true)).toBe(true);
    for (const status of ["pending", "rejected", "reupload_requested"]) {
      expect(mayChangeUnsettledPayment(status)).toBe(true);
      expect(shouldOfferPaymentChoices(status, true)).toBe(true);
      expect(shouldOfferPaymentChoices(status, false)).toBe(false);
    }
    for (const status of ["approved", "refunded", "refund_requested"]) {
      expect(mayChangeUnsettledPayment(status)).toBe(false);
      expect(shouldOfferPaymentChoices(status, true)).toBe(false);
    }
    expect(route).toContain("allowPendingRechoice");
    expect(stage).toContain("shouldOfferPaymentChoices(status, allowPendingRechoice || rechooseOpen)");
    expect(stage).toContain('data-testid="previous-payment-rechoice"');
    // Copy now lives in the i18n domain (en block) and is wired via keys.
    const lineupDomain = src("src/lib/i18n/domains/sessions-lineup.ts");
    expect(stage).toContain('tx("sessions.pay.earlierRecorded")');
    expect(stage).toContain('tx("sessions.pay.changeMethod")');
    expect(lineupDomain).toContain('"sessions.pay.earlierRecorded": "Your earlier request is still recorded. If you already transferred money, do not pay again');
    expect(lineupDomain).toContain('"sessions.pay.changeMethod": "Change payment method"');
  });

  it("preserves backend settlement authority and adds rechoice audit metadata", () => {
    const pay = src("src/lib/payments-flow.functions.ts");
    expect(pay).toContain('supabase.rpc("resubmit_my_payment_receipt"');
    expect(pay).toContain('_kind: "payer_method_changed"');
    expect(pay).toContain("previous_receipt_path: before.receipt_path ?? null");
    expect(pay).toContain('auditPayerMethodChange(supabase, data.session_id, row?.id, previousPayment, "upload")');
    expect(pay).not.toContain('.from("participant_payments").delete()');
  });

  it("confirmed pitch tick has no colored circular background, pending remains legible", () => {
    const pitch = src("src/components/lineup/LineupPitch.tsx");
    expect(pitch).toContain('pendingTick ? "text-amber-300 motion-safe:animate-');
    expect(pitch).toContain(': "text-emerald-300"');
    expect(pitch).not.toContain("rounded-full bg-emerald-500 text-white ring-1");
  });

  it("QR is bigger, save/open is accessible, and fallback does not change the bank QR", () => {
    expect(stage).toContain("max-h-[min(50dvh,440px)]");
    expect(stage).toContain('aria-label="Save DuitNow QR image"');
    expect(stage).toContain("URL.createObjectURL(blob)");
    expect(stage).toContain('target="_blank" rel="noopener noreferrer"');
    expect(stage).toContain("src={url}");
    expect(stage).toContain("PAY EXACT AMOUNT");
    expect(stage).not.toContain("If your bank shows a different fixed amount");
  });

  it("Home discovery retains real geo counts but removes AI-looking particle/copy clutter", () => {
    expect(homeDiscover).toContain("useDiscoveryOrigin()");
    expect(homeDiscover).toContain("nearbyN");
    expect(homeDiscover).toContain("View on map");
    expect(homeDiscover).not.toContain("bgWords.map");
    expect(homeDiscover).not.toContain("particles.map");
    expect(homeDiscover).not.toContain("float-orb");
    expect(home).toContain('to="/sessions/map"');
    expect(home).toContain('to="/discover"');
    expect(home).not.toContain("float-orb-1");
  });

  it("Map keeps search and mode visible with progressive filters and manual city on demand", () => {
    expect(map).toContain('data-testid="map-filter-panel"');
    expect(map).toContain("aria-expanded={showFilters}");
    expect(map).toContain("showFilters && (");
    expect(map).toContain("setShowCitySearch((v) => !v)");
    expect(map).toContain("showCitySearch && origin.source");
    expect(map).toContain('data-testid="map-discovery-origin"');
    expect(map).toContain("setManualPlace({ lat, lng, label })");
    expect(map).not.toContain('onClick={() => geo.set(lat, lng)}');
  });

  it("Map uses legible controls and dark sheet rather than translucent overlay clutter", () => {
    expect(map).toContain("bg-[#081411]/95");
    expect(map).toContain("bg-[#081411]/[0.97]");
    expect(map).toContain("Nearby sessions");
    expect(map).toContain("min-h-11");
    expect(map).toContain("focus-visible:ring-2");
  });

  it("WhatsApp lineup ends in the five-pillar ethic, not the old phrase", () => {
    const text = withSplitHalvesWhatsAppDetails("Authorized lineup",config);
    expect(text).toContain("Iman, Workrate, Ikhlas and Respect");
    expect(text.toLowerCase()).not.toContain("brotherhood");
    expect(withSplitHalvesWhatsAppDetails("LEGACY",null)).toBe("LEGACY");
  });
});
