import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Static guard tests for the atomic waitlist-promotion RPC wiring.
 *
 * The legacy count-then-update promotion in sessions.functions.ts had a
 * capacity-overbook race (two concurrent leavers could each promote one
 * waitlister into one freed seat). Migration 20260823190500 added the
 * serialized `promote_next_waitlist_player` RPC; these guards pin BOTH call
 * sites to use it, keep the graceful fallback when the migration isn't yet
 * applied in a preview env, and require the promoted player to be notified
 * with an FCM push through enqueueNotification.
 */

const SRC = "src/lib/sessions.functions.ts";
const MIGRATION = "20260823190500_atomic_waitlist_promotion.sql";

function readSource(rel: string): string {
  return readFileSync(resolve(process.cwd(), rel), "utf8");
}

describe("waitlist wiring — both leave paths call the atomic RPC", () => {
  const src = readSource(SRC);

  it.each([
    ["cancelParticipation", "export const cancelParticipation", "export const joinSession"],
    ["leaveSession", "export const leaveSession", "export const checkInWithQr"],
  ])("%s uses promote_next_waitlist_player with p_session_id", (_name, start, end) => {
    const body = src.slice(src.indexOf(start), src.indexOf(end));
    expect(body).toMatch(/rpc\(\s*"promote_next_waitlist_player"/);
    expect(body).toContain("p_session_id");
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

  it.each([
    ["cancelParticipation", "export const cancelParticipation", "export const joinSession"],
    ["leaveSession", "export const leaveSession", "export const checkInWithQr"],
  ])("%s promotes only after vacating a real seat (wasJoined gate)", (_name, start, end) => {
    const body = src.slice(src.indexOf(start), src.indexOf(end));
    expect(body).toContain("if (wasJoined)");
    const rpcCall = body.search(/rpc\(\s*"promote_next_waitlist_player"/);
    const gate = body.indexOf("if (wasJoined)");
    expect(rpcCall).toBeGreaterThan(gate);
  });
});

describe("waitlist wiring — graceful degradation + notification", () => {
  const src = readSource(SRC);

  it("both call sites tolerate a missing RPC (PGRST202/42883/42704) without throwing", () => {
    // Preview environments may not have migration 20260823190500 applied yet;
    // the leave itself must still succeed.
    const fallbacks = [...src.matchAll(/promote_next_waitlist_player[\s\S]{0,1200}?PGRST202/g)];
    expect(fallbacks.length).toBe(2);
  });

  it("uses `as never` typing cast on both RPC calls (types land post-migration)", () => {
    expect((src.match(/"promote_next_waitlist_player" as never/g) || []).length).toBe(2);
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
});

const RSVP_SRC = "src/lib/rsvp.functions.ts";

describe("waitlist wiring — setRsvp out path (SB-14) uses the atomic RPC", () => {
  const rsvp = readSource(RSVP_SRC);
  const body = rsvp.slice(
    rsvp.indexOf("export const setRsvp"),
    rsvp.indexOf("export const setEnRoute"),
  );

  it('setRsvp promotes via rpc("promote_next_waitlist_player") with p_session_id', () => {
    expect(body).toMatch(/rpc\(\s*"promote_next_waitlist_player"/);
    expect(body).toContain("p_session_id: data.session_id");
  });

  it("setRsvp has no legacy JS count-then-update promotion", () => {
    expect(body).not.toContain('.in("status", ["joined", "attended"])');
    expect(body).not.toMatch(/\.update\(\{\s*status:\s*"joined"\s*\}\)/);
  });

  it("setRsvp tolerates a missing RPC (PGRST202/42883/42704)", () => {
    expect(body).toMatch(
      /promote_next_waitlist_player[\s\S]{0,800}?PGRST202[\s\S]{0,80}?42883[\s\S]{0,80}?42704/,
    );
  });

  it("setRsvp notifies the RPC-returned player with waitlist_promoted and the dedup key", () => {
    expect(body).toContain('_type: "waitlist_promoted"');
    expect(body).toContain("_dedup_key: `waitlist-promote:${data.session_id}:${promotedId}`");
  });
});
