import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { deriveMineList } from "@/lib/sessions-list-derive";

const mineRoute = () => readFileSync("src/routes/_tabs.sessions.tsx", "utf8");
const paymentsRoute = () => readFileSync("src/routes/sessions_.$sessionId.payments.tsx", "utf8");
const pitch = () => readFileSync("src/components/lineup/LineupPitch.tsx", "utf8");
const hostLineup = () => readFileSync("src/components/lineup/SessionLineupBlock.tsx", "utf8");

describe("034 annotations: host visibility and filter recovery", () => {
  const hosted = { id: "owner-1", title: "Hosted football", start_at: "2026-11-08T06:00:00Z", end_at: "2026-11-08T08:00:00Z" };
  it("shows authenticated host in Active without a participant row", () => {
    expect(deriveMineList({ active: [], upcoming: [], hosting: [hosted], invited: [] }, { subTab: "active", now: null }))
      .toEqual([hosted]);
  });
  it("does not duplicate a host who is also a participant", () => {
    expect(deriveMineList({ active: [hosted], upcoming: [hosted], hosting: [hosted], invited: [] }, { subTab: "active", now: null }))
      .toHaveLength(1);
    expect(deriveMineList({ hosting: [hosted] }, { subTab: "hosting", now: null }))
      .toHaveLength(1);
  });
  it("never populates a past host from a historic bucket into Active", () => {
    expect(deriveMineList({ active: [], upcoming: [], hosting: [], completed: [hosted] }, { subTab: "active", now: null }))
      .toEqual([]);
  });
  it("My Sessions switches away from a Trending subfilter and errors are truthful", () => {
    expect(mineRoute()).toContain('prev.tab === "mine" && ["active", "hosting", "history"].includes(prev.sub) ? prev.sub : "active"');
    const server=readFileSync("src/lib/sessions-mine.functions.ts", "utf8");
    expect(server).toContain('if (hostingError) throw new Error("Could not load hosted sessions. Please retry.");');
    expect(mineRoute()).toContain('...(grouped.hosting ?? [])');
  });
});

describe("034 annotations: visible host position management", () => {
  it("keeps the host Move control on the player photo rather than clipped under GK", () => {
    const src=pitch();
    expect(src).not.toContain('className="absolute -right-3 -top-5 z-20');
    expect(src).toContain("The host taps the portrait itself");
    expect(src).toContain("className=\"relative z-10 inline-flex min-h-11 min-w-11");
    expect(src).toContain("onClick={() => onHostTap(teamIndex, slot.key, spot.userId)}");
    expect(src).toContain('aria-label={t("sessions.lineup.host.moveLabel"');
  });
  it("renders a separate host-only fallback and retains guarded HostMoveSheet", () => {
    const src=hostLineup();
    expect(src).toContain("member?.canEdit && member.spots.some");
    expect(src).toContain("Manage player positions");
    expect(src).toContain("<HostMoveSheet");
    expect(src).toContain("setHostPlayer({ userId: spot.userId");
    expect(src).not.toContain("supabase.from('profiles').select('phone')");
  });
});

describe("034 annotations: payment demo and consent boundaries", () => {
  it("explains Demo and confirms before writing sample rows", () => {
    const src=paymentsRoute();
    expect(src).toContain("For host testing only. Creates labeled sample records");
    expect(src).toContain('Create a TEST payment row in this live session?');
    expect(src).toContain('Remove DEMO payment rows for this session?');
    expect(src).toContain('aria-label="Demo payments — sample records for testing only"');
  });
  it("does not disclose private participant phone numbers", () => {
    const src=paymentsRoute();
    expect(src).not.toContain('phone_number');
    expect(src).toContain("MessageCircle");
  });
});
