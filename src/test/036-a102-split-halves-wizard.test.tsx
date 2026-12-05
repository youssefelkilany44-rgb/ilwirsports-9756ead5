import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { SplitHalvesHostSetup } from "@/components/sessions/SplitHalvesHostSetup";
import { initialSplitHalvesDraft, splitHalvesHasMixedPaymentClasses } from "@/lib/sessions/split-halves";

describe("Spec 036 A102 — football/futsal host creation controls (release gated)", () => {
  const render = (sportName: string | null, enabled: boolean) =>
    renderToStaticMarkup(createElement(SplitHalvesHostSetup, {
      sportName, value: enabled ? initialSplitHalvesDraft(3) : null, onChange: () => {},
    }));
  it("only offers the optional controls to Football and Futsal", () => {
    for (const sport of ["Football", "Futsal"]) {
      expect(render(sport, false)).toContain("Enable Split-Halves mode");
      expect(render(sport, false)).toContain('aria-checked="false"');
    }
    for (const sport of ["Basketball", "Cricket", "Badminton", null]) {
      expect(render(sport, false)).toBe("");
      expect(render(sport, true)).toBe("");
    }
  });
  it("explains the OFF default and the complete player, QR and host process only after ON", () => {
    const off = render("Football", false);
    expect(off).toContain("OFF by default");
    expect(off).toContain('aria-checked="false"');
    expect(off).not.toContain("How Pay as You Play works");
    const on = render("Football", true);
    expect(on).toContain("How Pay as You Play works");
    expect(on).toContain("reusable DuitNow QR");
    expect(on).toContain("Pay at Venue");
    expect(on).toContain("Payments Console");
    expect(on).toContain("H1, H2, H3 or H4");
    expect(on).toContain("existing paid bookings cannot be silently repriced");
  });
  it("explains that all-free Split-Halves bookings need no payment QR or receipt", () => {
    const freeMarkup = render("Football", true);
    expect(freeMarkup).toContain('data-testid="split-halves-free-booking"');
    expect(freeMarkup).toContain("Free match");
    expect(freeMarkup).toContain("Make all free");
    expect(freeMarkup).toContain("without a QR, receipt or Pay at Venue payment");
    expect(freeMarkup).not.toContain('data-testid="split-halves-paid-booking"');

    const paid = initialSplitHalvesDraft();
    paid.tiers = paid.tiers.map((tier) => ({ ...tier, price_cents: tier.halves * 700 }));
    const paidMarkup = renderToStaticMarkup(createElement(SplitHalvesHostSetup, {
      sportName: "Football", value: paid, onChange: () => {},
    }));
    expect(paidMarkup).toContain('data-testid="split-halves-paid-booking"');
    expect(paidMarkup).toContain("reusable static DuitNow QR");
    expect(paidMarkup).not.toContain('data-testid="split-halves-free-booking"');
  });
  it("keeps free mode free at the server, never requiring a host payment QR", () => {
    const backend = readFileSync("src/lib/sessions.functions.ts", "utf8");
    const certs = readFileSync("src/lib/sessions/split-halves-attestation.server.ts", "utf8");
    expect(backend).toContain("if (fullCents > 0)");
    expect(certs).toContain("request.fullAmountCents > 0");
    expect(certs).toContain("request.fullAmountCents === 0 || !!request.paymentQrUrl");
  });
  it("warns about mixed free/paid package drafts without preventing sequential price editing", () => {
    const mixed = initialSplitHalvesDraft(3);
    mixed.tiers[0].price_cents = 700;
    expect(splitHalvesHasMixedPaymentClasses(mixed)).toBe(true);
    const html = renderToStaticMarkup(createElement(SplitHalvesHostSetup, {
      sportName: "Football", value: mixed, onChange: () => {},
    }));
    expect(html).toContain('role="alert"');
    expect(html).toContain("Mixed free/paid packages cannot be published yet");
    expect(splitHalvesHasMixedPaymentClasses(initialSplitHalvesDraft())).toBe(false);
    mixed.tiers[1].price_cents = 1300;
    mixed.tiers[2].price_cents = 1800;
    expect(splitHalvesHasMixedPaymentClasses(mixed)).toBe(false);
  });
  it("uses selected tier prices in review and access copy, not the legacy Free fee mode", () => {
    const wizard = readFileSync("src/routes/sessions.new.tsx", "utf8");
    const backend = readFileSync("src/lib/sessions.functions.ts", "utf8");
    const editor = readFileSync("src/lib/sessions/split-halves-edit.server.ts", "utf8");
    expect(wizard).toContain('t("sessions.create.slots.payg")} · ${splitHalvesPriceSummary(form.split_halves)}');
    expect(wizard).toContain('const paid = wizardFeeCents(form, Number(form.capacity) || 1) > 0');
    expect(wizard).toContain("splitHalvesHasMixedPaymentClasses(createForm.split_halves)");
    expect(backend).toContain("SPLIT_HALVES_MIXED_PAYMENT_UNSUPPORTED");
    expect(editor).toContain("SPLIT_HALVES_MIXED_PAYMENT_UNSUPPORTED");
  });
  it("is mounted at creation Step 2 only when football/futsal and staff flag allow", () => {
    const code = readFileSync("src/routes/sessions.new.tsx", "utf8");
    expect(code).toContain('{step === 1 && <FormatStep');
    expect(code).toContain('useFeatureFlag("split_halves_hosting")?.enabled === true');
    expect(code).toContain("SPLIT_HALVES_RELEASE_ENABLED && isFootballish && splitHalvesHostingAllowed");
    expect(code).toContain("split_halves: null as SplitHalvesConfig | null");
  });
  it("renders the host's 2..4 count stepper, descriptive minutes and tier fees", () => {
    const html = render("Futsal", true);
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain("Number of playing segments");
    expect(html).toContain("Add one playing segment");
    expect(html).toContain("Remove one playing segment");
    expect(html).toContain("Minutes per segment (optional information only)");
    expect(html).toContain("Offer 1 half");
    expect(html).toContain("Full match is required");
    expect(html).toContain("Price for full match, MYR");
  });
  it("releases the guarded code path but keeps new sessions OFF until staff enables hosting", () => {
    const source = readFileSync("src/routes/sessions.new.tsx", "utf8");
    const backend = readFileSync("src/lib/sessions.functions.ts", "utf8");
    const feature = readFileSync("src/lib/sessions/split-halves.ts", "utf8");
    expect(feature).toContain("SPLIT_HALVES_RELEASE_ENABLED = true as const");
    expect(source).toContain("SPLIT_HALVES_RELEASE_ENABLED && isFootballish && splitHalvesHostingAllowed");
    expect(source).toContain("split_halves: null as SplitHalvesConfig | null");
    expect(backend).toContain("SPLIT_HALVES_HOSTING_DISABLED");
    expect(backend).toContain("create_session_with_split_halves_attested");
    expect(source).toContain("split_halves: SPLIT_HALVES_RELEASE_ENABLED ? (form.split_halves ?? null) : null");
    expect(source).not.toContain("split_halves: form.split_halves");
  });
  it("fails closed in guided host MCP creation rather than silently making a flat-fee session", () => {
    const mcp = readFileSync("src/lib/mcp/tools/host-create-session.ts", "utf8");
    expect(mcp).toContain("split_halves_enabled: z.boolean().optional()");
    expect(mcp).toContain("split_halves_count: z.union([z.literal(2), z.literal(3), z.literal(4)])");
    expect(mcp).toContain("input.split_halves_enabled === true || input.split_halves_count !== undefined");
    expect(mcp).toContain("SPLIT_HALVES_NOT_RELEASED");
    expect(mcp.indexOf("SPLIT_HALVES_NOT_RELEASED")).toBeLessThan(mcp.indexOf("const missing = missingSteps"));
  });
});
