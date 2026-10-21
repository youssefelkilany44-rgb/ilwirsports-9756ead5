import { describe, expect, it } from "vitest";
import { KAABA_LAT, KAABA_LNG, qiblaBearingDeg } from "@/lib/qibla";

// T046 / FR-020 — Qibla bearing checked against reference bearings for three
// cities. The reference uses a DIFFERENT method from qibla.ts (unit-vector
// projection onto the local north/east frame, not the atan2 formula), so a
// shared mistake in one method cannot pass silently. Both methods agree to
// 1e-8 degrees at these points (see evidence/qibla-accuracy.md).
//
// The implementation rounds to 0.1 degree, so the allowed deviation is 0.05.

function referenceBearingDeg(lat: number, lng: number): number {
  const r = (d: number) => (d * Math.PI) / 180;
  const p = [Math.cos(r(lat)) * Math.cos(r(lng)), Math.cos(r(lat)) * Math.sin(r(lng)), Math.sin(r(lat))];
  const k = [
    Math.cos(r(KAABA_LAT)) * Math.cos(r(KAABA_LNG)),
    Math.cos(r(KAABA_LAT)) * Math.sin(r(KAABA_LNG)),
    Math.sin(r(KAABA_LAT)),
  ];
  const dot = p[0] * k[0] + p[1] * k[1] + p[2] * k[2];
  const t = [0, 1, 2].map((i) => k[i] - dot * p[i]);
  const north = [-Math.sin(r(lat)) * Math.cos(r(lng)), -Math.sin(r(lat)) * Math.sin(r(lng)), Math.cos(r(lat))];
  const east = [-Math.sin(r(lng)), Math.cos(r(lng)), 0];
  const n = t[0] * north[0] + t[1] * north[1] + t[2] * north[2];
  const e = t[0] * east[0] + t[1] * east[1] + t[2] * east[2];
  return ((Math.atan2(e, n) * 180) / Math.PI + 360) % 360;
}

const CITIES: Array<{ name: string; lat: number; lng: number }> = [
  { name: "Kuala Lumpur", lat: 3.139, lng: 101.6869 },
  { name: "London", lat: 51.5074, lng: -0.1278 },
  { name: "New York", lat: 40.7128, lng: -74.006 },
];

describe("T046 / FR-020: Qibla bearing matches reference bearings within display precision", () => {
  it.each(CITIES)("$name: implementation deviates from the reference by at most 0.05 degrees", ({ lat, lng }) => {
    const impl = qiblaBearingDeg(lat, lng);
    const ref = referenceBearingDeg(lat, lng);
    expect(Math.abs(impl - ref)).toBeLessThanOrEqual(0.05);
  });

  it("negative control: a bearing from the wrong side of the planet is far outside tolerance", () => {
    // Same city, longitude sign flipped — must NOT match the reference.
    const wrong = qiblaBearingDeg(3.139, -101.6869);
    const ref = referenceBearingDeg(3.139, 101.6869);
    expect(Math.abs(wrong - ref)).toBeGreaterThan(5);
  });

  it("negative control: a non-coordinate (0,0) is rejected by the validator before any bearing is shown", async () => {
    const { isValidCoord } = await import("@/lib/qibla");
    expect(isValidCoord(0, 0)).toBe(false);
  });
});
