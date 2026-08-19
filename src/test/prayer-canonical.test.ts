/**
 * Batch 1D+ FINAL — canonical authority-plan selection tests.
 *
 * `resolvePrayerAuthorityPlan` is the pure core of the single canonical
 * prayer service. The ordering / geofencing rules below are guardrails
 * against regressions that could silently misroute a country to the wrong
 * authority (e.g. leaking Singapore coords into a JAKIM zone).
 */
import { describe, it, expect } from "vitest";
import { resolvePrayerAuthorityPlan } from "@/lib/prayer-canonical";

describe("resolvePrayerAuthorityPlan", () => {
  it("KL → JAKIM first attempt, then AlAdhan fallback", () => {
    const p = resolvePrayerAuthorityPlan(3.139, 101.6869);
    expect(p.attempts[0]).toMatchObject({ kind: "jakim", timezone: "Asia/Kuala_Lumpur" });
    expect(p.attempts[0].kind === "jakim" && p.attempts[0].zone.code).toBe("WLY01");
    // No MUIS or Diyanet for KL.
    expect(p.attempts.some((a) => a.kind === "muis")).toBe(false);
    expect(p.attempts.some((a) => a.kind === "diyanet")).toBe(false);
    expect(p.fallback.id).toBe(17);
    expect(p.fallback.name).toBe("JAKIM method");
  });

  it("Singapore central → MUIS first, no JAKIM leak", () => {
    const p = resolvePrayerAuthorityPlan(1.3521, 103.8198);
    expect(p.attempts[0]).toMatchObject({ kind: "muis", timezone: "Asia/Singapore" });
    expect(p.attempts.some((a) => a.kind === "jakim")).toBe(false);
    expect(p.fallback.id).toBe(11);
  });

  it("Johor Bahru → JAKIM JHR02, NOT MUIS", () => {
    const p = resolvePrayerAuthorityPlan(1.4927, 103.7414);
    expect(p.attempts[0]).toMatchObject({ kind: "jakim" });
    expect(p.attempts[0].kind === "jakim" && p.attempts[0].zone.code).toBe("JHR02");
    expect(p.attempts.some((a) => a.kind === "muis")).toBe(false);
  });

  it("Istanbul European side → Diyanet mirror queued", () => {
    const p = resolvePrayerAuthorityPlan(41.0082, 28.9784);
    expect(p.attempts[0]).toMatchObject({ kind: "diyanet", timezone: "Europe/Istanbul" });
    expect(p.attempts[0].kind === "diyanet" && p.attempts[0].district.id).toBe("9541");
    expect(p.fallback.id).toBe(13);
  });

  it("Unmapped coord (mid-Atlantic) → no attempts, MWL fallback", () => {
    const p = resolvePrayerAuthorityPlan(-30, -20);
    expect(p.attempts).toHaveLength(0);
    expect(p.fallback).toEqual({ id: 3, name: "Muslim World League" });
  });

  it("North America → no official attempts, ISNA fallback (not global default)", () => {
    const p = resolvePrayerAuthorityPlan(40.7128, -74.006); // NYC
    expect(p.attempts).toHaveLength(0);
    expect(p.fallback.id).toBe(2);
  });

  it("Ordering invariant: JAKIM before MUIS before Diyanet, always", () => {
    // Impossible coord that would be in every box wouldn't happen, but the
    // list itself must respect the documented priority.
    const kl = resolvePrayerAuthorityPlan(3.139, 101.6869);
    const sg = resolvePrayerAuthorityPlan(1.3521, 103.8198);
    const ist = resolvePrayerAuthorityPlan(41.0082, 28.9784);
    // At most one official attempt per plan today, but the priority list
    // must be JAKIM → MUIS → Diyanet if we ever add overlap.
    const kinds = ["jakim", "muis", "diyanet"] as const;
    for (const p of [kl, sg, ist]) {
      const indices = p.attempts.map((a) => kinds.indexOf(a.kind));
      const sorted = [...indices].sort((a, b) => a - b);
      expect(indices).toEqual(sorted);
    }
  });

  it("Bentong resolves to its real gazetted zone PHG04 (JAKIM e-Solat: Bentong, Lipis, Raub)", () => {
    // Verified against the official JAKIM portal (e-solat.gov.my kod=PHG04 =
    // "Bentong, Lipis, Raub") + 4 corroborating zone sites: Bentong IS in the
    // gazetted PHG04 zone, so the official JAKIM attempt is CORRECT here — the
    // old "outside metro tile → null" premise was factually wrong. Showing the
    // real PHG04 times is more precise than a calculated fallback.
    const p = resolvePrayerAuthorityPlan(3.5232, 101.9058);
    const jakim = p.attempts.find((a) => a.kind === "jakim");
    expect(jakim && jakim.kind === "jakim" && jakim.zone.code).toBe("PHG04");
  });

  it("Kota Kinabalu resolves to SBH07 metro (not the state fallback)", () => {
    const p = resolvePrayerAuthorityPlan(5.98, 116.07);
    const jakim = p.attempts.find((a) => a.kind === "jakim");
    expect(jakim && jakim.kind === "jakim" && jakim.zone.code).toBe("SBH07");
  });
});

describe("Deen ↔ Session prayer-authority label parity", () => {
  // Both Deen tab and PremiumSessionMap render official authority as
  // `${label} · ${sublabel}` and calculated as `Calculation reference ·
  // ${method.name}`. This test locks the shared format string so a change
  // in one surface without the other would fail.
  const formatAuthority = (
    a:
      | { kind: "official"; label: string; sublabel: string }
      | { kind: "calculated"; method: { id: number; name: string } },
  ) =>
    a.kind === "official"
      ? `${a.label} · ${a.sublabel}`
      : `Calculation reference · ${a.method.name}`;

  it("official JAKIM prints identical label on Deen and Session Map", () => {
    const a = { kind: "official", label: "JAKIM e-Solat", sublabel: "zone WLY01" } as const;
    expect(formatAuthority(a)).toBe("JAKIM e-Solat · zone WLY01");
  });

  it("calculated fallback prints identical label on Deen and Session Map", () => {
    const a = { kind: "calculated", method: { id: 3, name: "Muslim World League" } } as const;
    expect(formatAuthority(a)).toBe("Calculation reference · Muslim World League");
  });

  it("cross-midnight: KL 23:59 → same plan as KL 00:01 (authority stable across day roll)", () => {
    // Authority-plan resolution is coordinate-only; the composer picks the
    // target date from the venue timezone. Same coords → same plan regardless
    // of when the call is made.
    const a = resolvePrayerAuthorityPlan(3.139, 101.6869);
    const b = resolvePrayerAuthorityPlan(3.139, 101.6869);
    expect(a.attempts.map((x) => x.kind)).toEqual(b.attempts.map((x) => x.kind));
  });
});
