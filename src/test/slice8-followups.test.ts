/**
 * Slice 8 follow-ups:
 *  1. RQ + Supabase mock harness for Members tab pending→approved pill transition
 *     (removes the DB-trigger smoke dependency).
 *  2. Dedicated pending→rejected pill label transition test.
 *  3. Notifications filtering when clubId changes rapidly mid-session.
 *  4. Analytics safety for upgrade CTA + filter change when checkout
 *     cancels or fails after the click.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import {
  membershipPillState,
  upgradeCtaAnalyticsPayload,
  clubConsoleReturnTo,
} from "@/lib/club-console-helpers";
import { matchesFilter } from "@/lib/notifications-filter";
import {
  track,
  getAnalyticsBuffer,
  getLastEvent,
  __resetAnalyticsBufferForTests,
} from "@/lib/analytics";

beforeEach(() => __resetAnalyticsBufferForTests());

// ---------------------------------------------------------------------------
// 1. RQ + Supabase mock harness — Members tab pending → approved
// ---------------------------------------------------------------------------
describe("Members tab pending→approved (RQ + Supabase mock harness)", () => {
  type Member = { id: string; user_id: string; status: string };

  function makeSupabaseMock(initial: Member[]) {
    let rows = [...initial];
    return {
      rows: () => rows,
      from(_t: string) {
        const api: any = {
          select: () => api,
          eq: () => api,
          order: () => Promise.resolve({ data: rows, error: null }),
          update(patch: Partial<Member>) {
            return {
              eq: (_col: string, id: string) => {
                rows = rows.map((r) => (r.id === id ? { ...r, ...patch } : r));
                return Promise.resolve({ data: null, error: null });
              },
            };
          },
        };
        return api;
      },
    };
  }

  it("pill flips from actions → label('active') after the mutation + invalidate", async () => {
    const supa = makeSupabaseMock([
      { id: "m1", user_id: "u1", status: "pending_payment" },
    ]);
    const qc = new QueryClient();
    const key = ["club-members", "club-1"];

    await qc.prefetchQuery({
      queryKey: key,
      queryFn: async () => (await supa.from("club_memberships").order()).data!,
    });
    let members = qc.getQueryData<Member[]>(key)!;
    expect(membershipPillState(members[0].status)).toEqual({ kind: "actions" });

    // Approve: mutate then invalidate, as the Members tab does.
    await supa.from("club_memberships").update({ status: "active" }).eq("id", "m1");
    await qc.invalidateQueries({ queryKey: key });
    await qc.refetchQueries({ queryKey: key });

    members = qc.getQueryData<Member[]>(key)!;
    expect(membershipPillState(members[0].status)).toEqual({
      kind: "label",
      label: "active",
    });
  });

  // -------------------------------------------------------------------------
  // 2. Dedicated pending → rejected pill label transition
  // -------------------------------------------------------------------------
  it("pill flips to label('rejected') immediately after rejection", async () => {
    const supa = makeSupabaseMock([
      { id: "m2", user_id: "u2", status: "pending_payment" },
    ]);
    const qc = new QueryClient();
    const key = ["club-members", "club-2"];
    await qc.prefetchQuery({
      queryKey: key,
      queryFn: async () => (await supa.from("club_memberships").order()).data!,
    });
    expect(membershipPillState(qc.getQueryData<Member[]>(key)![0].status)).toEqual({
      kind: "actions",
    });

    await supa.from("club_memberships").update({ status: "rejected" }).eq("id", "m2");
    await qc.invalidateQueries({ queryKey: key });
    await qc.refetchQueries({ queryKey: key });

    expect(membershipPillState(qc.getQueryData<Member[]>(key)![0].status)).toEqual({
      kind: "label",
      label: "rejected",
    });
  });
});

// ---------------------------------------------------------------------------
// 3. Notifications filtering when clubId changes rapidly
// ---------------------------------------------------------------------------
describe("Notifications filter — rapid clubId switching", () => {
  type N = { id: string; type: string; clubId: string };
  const notes: N[] = [
    { id: "n1", type: "club_join_pending", clubId: "club-A" },
    { id: "n2", type: "club_join_approved", clubId: "club-A" },
    { id: "n3", type: "club_join_pending", clubId: "club-B" },
    { id: "n4", type: "session_invite", clubId: "club-B" },
    { id: "n5", type: "payment_received", clubId: "club-C" },
  ];

  function visible(activeClub: string, filter: Parameters<typeof matchesFilter>[1]) {
    return notes
      .filter((n) => n.clubId === activeClub)
      .filter((n) => matchesFilter(n.type, filter))
      .map((n) => n.id);
  }

  it("labels track the active club after rapid A→B→C→A switches", () => {
    const sequence = ["club-A", "club-B", "club-C", "club-A"];
    const seen = sequence.map((c) => visible(c, "clubs"));
    expect(seen).toEqual([["n1", "n2"], ["n3"], [], ["n1", "n2"]]);
    // Sessions tab must never bleed club_* into it after a switch.
    expect(visible("club-B", "sessions")).toEqual(["n4"]);
    expect(visible("club-C", "other")).toEqual(["n5"]);
  });
});

// ---------------------------------------------------------------------------
// 4. Analytics still fire safely on upgrade cancel / failure after CTA click
// ---------------------------------------------------------------------------
describe("Upgrade flow cancel / failure — analytics safety", () => {
  it("CTA click + checkout cancel both record with safe values", () => {
    const payload = upgradeCtaAnalyticsPayload({ clubId: "c1", tier: "free" });
    track("club_console_upgrade_cta_click", payload);
    // Simulate user landing back on returnTo after HitPay cancel.
    track("notifications_filter_change", { filter: "clubs" });

    const buf = getAnalyticsBuffer();
    expect(buf.map((e) => e.name)).toEqual([
      "club_console_upgrade_cta_click",
      "notifications_filter_change",
    ]);
    expect(buf[0].props).toMatchObject({
      clubId: "c1",
      current_tier: "free",
      source: "club_console_hero",
    });
    // returnTo round-trip is canonical.
    expect(clubConsoleReturnTo("c1")).toBe("/clubs/c1/manage");
  });

  it("CTA click with missing clubId/tier still emits a usable event on failure", () => {
    track(
      "club_console_upgrade_cta_click",
      upgradeCtaAnalyticsPayload({
        clubId: undefined as unknown as string,
        tier: undefined as unknown as string,
      }),
    );
    // Simulate failure: filter pill click after returning to console.
    track("notifications_filter_change", { filter: undefined });

    const last = getLastEvent();
    expect(last?.name).toBe("notifications_filter_change");
    expect(getAnalyticsBuffer()[0].props).toMatchObject({
      source: "club_console_hero",
    });
  });
});
