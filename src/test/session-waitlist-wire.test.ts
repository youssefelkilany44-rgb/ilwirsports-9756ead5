import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/** Static contract for one atomic release + promotion transition. */

const SRC = "src/lib/sessions.functions.ts";
const MIGRATION = "20260823190500_atomic_waitlist_promotion.sql";
const REPAIR_MIGRATION = "20261101113000_session_host_seat_safe.sql";

function readSource(rel: string): string {
  return readFileSync(resolve(process.cwd(), rel), "utf8");
}

describe("waitlist wiring — both leave paths use the atomic transition", () => {
  const src = readSource(SRC);

  it.each([
    ["cancelParticipation", "export const cancelParticipation", "export const joinSession"],
    ["leaveSession", "export const leaveSession", "export const checkInWithQr"],
  ])("%s releases and promotes once with the authenticated actor", (_name, start, end) => {
    const body = src.slice(src.indexOf(start), src.indexOf(end));
    expect(body).toMatch(/rpc\(\s*"release_session_participant_and_promote_waitlist"/);
    expect(body).toContain('p_action: "self_leave"');
    expect(body).toContain("p_actor_id: userId");
    expect(body).toContain("p_session_id:");
    expect(body).toContain("transition.promoted_user_id");
    expect(body).not.toContain('rpc("promote_next_waitlist_player"');
  });

  it.each([
    ["cancelParticipation", "export const cancelParticipation", "export const joinSession"],
    ["leaveSession", "export const leaveSession", "export const checkInWithQr"],
  ])("%s reports the attended self-leave refusal with a safe RSVP-out recovery", (_name, start, end) => {
    const body = src.slice(src.indexOf(start), src.indexOf(end));
    expect(body).toContain("ATTENDED_PARTICIPANT_CANNOT_SELF_LEAVE");
    expect(body).toContain("[attendance_preserved]");
    expect(body).toContain("use RSVP out");
  });

  it("leaveSession no longer contains legacy JS count-then-update promotion", () => {
    const fnStart = src.indexOf("export const leaveSession");
    const fnEnd = src.indexOf("export const checkInWithQr");
    const body = src.slice(fnStart, fnEnd);
    expect(body).not.toContain('.in("status", ["joined", "attended"])');
    expect(body).not.toContain('select("user_id", { count:');
  });

  it("no JS waitlist-select-then-join-update remains anywhere in the file", () => {
    const jsPromotions = [
      ...src.matchAll(
        /\.eq\("status",\s*"waitlist"\)[\s\S]{0,400}?\.update\(\{\s*status:\s*"joined"\s*\}\)/g,
      ),
    ];
    expect(jsPromotions.length).toBe(0);
  });

});

describe("waitlist wiring — retries and exact promotion notification", () => {
  const src = readSource(SRC);

  it("maps row-lock conflicts to an explicit retry and does not fall back to a second promoter", () => {
    expect((src.match(/\[session_busy_retry\]/g) || []).length).toBeGreaterThanOrEqual(2);
    expect(src).not.toContain('rpc("promote_next_waitlist_player"');
  });

  it.each([
    ["cancelParticipation", "export const cancelParticipation", "export const joinSession"],
    ["leaveSession", "export const leaveSession", "export const checkInWithQr"],
  ])("%s notifies the promoted player via enqueueNotification (FCM fan-out)", (_n, start, end) => {
    const body = src.slice(src.indexOf(start), src.indexOf(end));
    expect(body).toContain('"@/lib/notify.server"');
    expect(body).toContain("enqueueNotification(");
    expect(body).toContain('"waitlist_promoted"');
  });

  it("notification copy tells the promoted player they're in", () => {
    expect(readSource(SRC)).toContain("You're in!");
  });
});

describe("migration contract still holds", () => {
  it("the RPC exists in the applied-forward-only migration", () => {
    const sql = readFileSync(resolve(process.cwd(), "supabase/migrations", MIGRATION), "utf8");
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.promote_next_waitlist_player");
    expect(sql).toContain("RETURNS uuid");
  });

  it("the repair transition suppresses only its paired trigger and returns the actual promoted id", () => {
    const sql = readFileSync(resolve(process.cwd(), "supabase/migrations", REPAIR_MIGRATION), "utf8");
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.release_session_participant_and_promote_waitlist(");
    expect(sql).toContain("ilwir.waitlist_promotion_rpc_session");
    expect(sql).toContain("AND auth.role() = 'service_role'");
    expect(sql).toContain("v_promoted := public.promote_next_waitlist_player(p_session_id)");
    expect(sql).toContain("'promoted_user_id', v_promoted");
    expect(sql).toContain("SESSION_BUSY_RETRY");
    expect(sql).toContain("ATTENDED_PARTICIPANT_CANNOT_SELF_LEAVE");
  });
});

const RSVP_SRC = "src/lib/rsvp.functions.ts";

describe("waitlist wiring — setRsvp out path shares the atomic release boundary", () => {
  const rsvp = readSource(RSVP_SRC);
  const body = rsvp.slice(
    rsvp.indexOf("export const setRsvp"),
    rsvp.indexOf("export const setEnRoute"),
  );

  it("setRsvp atomically records RSVP out, releases the seat, and promotes once", () => {
    expect(body).toMatch(/rpc\(\s*"release_session_participant_and_promote_waitlist"/);
    expect(body).toContain("p_session_id: data.session_id");
    expect(body).toContain('p_action: "self_rsvp_out"');
    expect(body).toContain("p_actor_id: userId");
    expect(body).toContain("result.promoted_user_id");
    expect(body).not.toContain('rpc("promote_next_waitlist_player"');
  });

  it("setRsvp has no legacy JS count-then-update promotion", () => {
    expect(body).not.toContain('.in("status", ["joined", "attended"])');
    expect(body).not.toMatch(/\.update\(\{\s*status:\s*"joined"\s*\}\)/);
  });

  it("setRsvp notifies the RPC-returned player with waitlist_promoted and the dedup key", () => {
    expect(body).toContain('_type: "waitlist_promoted"');
    expect(body).toContain("_dedup_key: `waitlist-promote:${data.session_id}:${promotedUserId}`");
  });
});
