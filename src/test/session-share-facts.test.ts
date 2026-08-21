import { describe, it, expect, vi } from "vitest";

/**
 * Regression lock for the session share brief (LOOP 3 audit finding):
 * the WhatsApp caption and copy/Telegram message MUST surface the two
 * highest-leverage decision facts — spots remaining and entry fee — using
 * only real, host-authoritative data. No fabrication: a line appears only
 * when the underlying value is known.
 *
 * ShareSheet pulls in server functions / posters at module load, so those
 * side-effectful modules are stubbed; the builders under test are pure.
 */
vi.mock("@/lib/sessions.functions", () => ({ ensureSessionShareInvite: vi.fn() }));
vi.mock("@/lib/external-open", () => ({ openWhatsAppShare: vi.fn() }));
vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("@/lib/share-poster", () => ({
  renderSharePoster: vi.fn(async () => new Blob()),
  hexA: (h: string) => h,
  capitalize: (s: string) => s,
  brandedLinkLabel: (u: string) => u,
}));

import { buildWhatsAppCaption, buildCopyMessage } from "@/components/sessions/ShareSheet";

const base = {
  id: "11111111-1111-1111-1111-111111111111",
  title: "Sunday Futsal",
  venue_name: "Kompleks Sukan",
  start_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
  capacity: 10,
  fee_cents: 1500,
  currency: "MYR",
  sports: { name: "Futsal" },
} as const;

const URL = "https://ilwirsports.app/join/sunday-futsal";

describe("session share brief — spots remaining + entry fee", () => {
  it("WhatsApp brief shows remaining spots and the paid entry fee", () => {
    const msg = buildWhatsAppCaption({ ...base }, URL, { spotsLeft: 6 });
    expect(msg).toContain("6 of 10 spots open");
    expect(msg).toContain("Entry 15.00 MYR");
    expect(msg).toContain(URL);
  });

  it("uses low-stock urgency copy when 3 or fewer spots remain", () => {
    const msg = buildWhatsAppCaption({ ...base }, URL, { spotsLeft: 2 });
    expect(msg).toContain("Only 2 spots left");
    expect(msg).not.toContain("of 10 spots open");
  });

  it("singularises the final spot", () => {
    const msg = buildWhatsAppCaption({ ...base }, URL, { spotsLeft: 1 });
    expect(msg).toContain("Only 1 spot left");
  });

  it("shows a waitlist line when the session is full", () => {
    const msg = buildWhatsAppCaption({ ...base }, URL, { spotsLeft: 0 });
    expect(msg).toMatch(/Full — join the waitlist/);
  });

  it("labels free sessions as free to play, never a fabricated price", () => {
    const msg = buildWhatsAppCaption({ ...base, fee_cents: 0 }, URL, { spotsLeft: 5 });
    expect(msg).toContain("Free to play");
    expect(msg).not.toMatch(/Entry \d/);
  });

  it("copy/Telegram message carries the same facts (parity) without emoji glyphs", () => {
    const msg = buildCopyMessage({ ...base }, URL, { spotsLeft: 4 });
    expect(msg).toContain("4 of 10 spots open");
    expect(msg).toContain("Entry 15.00 MYR");
    expect(msg).not.toContain("👥");
    expect(msg).not.toContain("💵");
  });

  it("omits the spots line entirely when capacity is unknown (no fabrication)", () => {
    const msg = buildWhatsAppCaption({ ...base, capacity: null }, URL, { spotsLeft: undefined });
    expect(msg).not.toMatch(/spots (open|left)/);
    expect(msg).not.toMatch(/join the waitlist/);
    // fee is still known → still shown
    expect(msg).toContain("Entry 15.00 MYR");
  });

  it("suppresses live decision facts once the session is completed", () => {
    const msg = buildWhatsAppCaption({ ...base }, URL, { spotsLeft: 6, state: "completed" });
    expect(msg).not.toMatch(/spots open/);
    expect(msg).not.toMatch(/Entry 15\.00/);
  });
});
