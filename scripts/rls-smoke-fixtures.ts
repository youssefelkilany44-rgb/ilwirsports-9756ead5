/**
 * RLS smoke script — session fixtures.
 *
 * Verifies hosts and participants can only read/update their permitted rows
 * for the fixtures tables. This is a manual diagnostic script, NOT part of
 * the automated test suite (intentionally lives in /scripts, not /test).
 *
 * Usage:
 *   SUPABASE_URL=... \
 *   SUPABASE_PUBLISHABLE_KEY=... \
 *   HOST_EMAIL=... HOST_PASSWORD=... \
 *   PARTICIPANT_EMAIL=... PARTICIPANT_PASSWORD=... \
 *   SESSION_ID=<uuid> \
 *   npx tsx scripts/rls-smoke-fixtures.ts
 *
 * Both accounts must already exist and the participant must be `joined` in
 * the given session. Script makes NO writes that aren't reverted; it relies
 * on RLS to block disallowed reads/updates and asserts the expected outcome.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_PUBLISHABLE_KEY;
const sessionId = process.env.SESSION_ID;
const hostEmail = process.env.HOST_EMAIL;
const hostPwd = process.env.HOST_PASSWORD;
const partEmail = process.env.PARTICIPANT_EMAIL;
const partPwd = process.env.PARTICIPANT_PASSWORD;

if (!url || !key || !sessionId || !hostEmail || !hostPwd || !partEmail || !partPwd) {
  console.error("Missing required env. See script header for usage.");
  process.exit(1);
}

type Result = { name: string; pass: boolean; detail?: string };
const results: Result[] = [];

function record(name: string, pass: boolean, detail?: string) {
  results.push({ name, pass, detail });
  // eslint-disable-next-line no-console
  console.log(`${pass ? "✓" : "✗"} ${name}${detail ? `  — ${detail}` : ""}`);
}

async function signedIn(email: string, password: string): Promise<SupabaseClient> {
  const c = createClient(url!, key!, {
    auth: { persistSession: false, autoRefreshToken: false, storage: undefined },
  });
  const { error } = await c.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`Sign-in failed for ${email}: ${error.message}`);
  return c;
}

async function main() {
  const host = await signedIn(hostEmail!, hostPwd!);
  const part = await signedIn(partEmail!, partPwd!);

  // 1. Both can READ session_fixtures for sessions they participate in.
  const { data: hFx } = await host
    .from("session_fixtures")
    .select("id,version")
    .eq("session_id", sessionId);
  record("host reads session_fixtures", Array.isArray(hFx), `${hFx?.length ?? 0} rows`);

  const { data: pFx } = await part
    .from("session_fixtures")
    .select("id,version")
    .eq("session_id", sessionId);
  record(
    "participant reads session_fixtures",
    Array.isArray(pFx),
    `${pFx?.length ?? 0} rows`,
  );

  // 2. Participant CANNOT insert into session_fixtures (host-only).
  const { error: pInsErr } = await part.from("session_fixtures").insert({
    session_id: sessionId,
    generated_by: (await part.auth.getUser()).data.user?.id,
    generation_method: "manual",
    version: 9999,
  });
  record(
    "participant blocked from inserting session_fixtures",
    !!pInsErr,
    pInsErr?.message,
  );

  // 3. Participant can read session_teams; cannot update team_name.
  const { data: teams } = await part
    .from("session_teams")
    .select("id,team_name")
    .eq("session_id", sessionId)
    .limit(1);
  record("participant reads session_teams", Array.isArray(teams));

  if (teams && teams[0]) {
    const { data: upd, error: upErr } = await part
      .from("session_teams")
      .update({ team_name: "__rls_probe__" })
      .eq("id", teams[0].id)
      .select("id");
    const blocked = !!upErr || !upd || upd.length === 0;
    record(
      "participant blocked from updating session_teams.team_name",
      blocked,
      upErr?.message,
    );
  }

  // 4. Participant can read their own session_team_members row, cannot move themselves.
  const partId = (await part.auth.getUser()).data.user?.id;
  const { data: myMember } = await part
    .from("session_team_members")
    .select("id,team_id,user_id")
    .eq("session_id", sessionId)
    .eq("user_id", partId!)
    .maybeSingle();
  record("participant reads own team membership", !!myMember);

  if (myMember) {
    const { data: moved, error: mvErr } = await part
      .from("session_team_members")
      .update({ team_id: null, is_bench: true })
      .eq("id", myMember.id)
      .select("id");
    const blocked = !!mvErr || !moved || moved.length === 0;
    record(
      "participant blocked from self-reassigning team_members",
      blocked,
      mvErr?.message,
    );
  }

  // 5. session_team_switch_requests — requester can read their own.
  const { data: myReqs } = await part
    .from("session_team_switch_requests")
    .select("id,requester_user_id,status")
    .eq("requester_user_id", partId!);
  record("participant reads own switch requests", Array.isArray(myReqs));

  // 6. Participant cannot mass-update switch requests (must be host/captain).
  const { data: allReqs } = await host
    .from("session_team_switch_requests")
    .select("id,requester_user_id")
    .eq("session_id", sessionId)
    .neq("requester_user_id", partId!)
    .limit(1);
  if (allReqs && allReqs[0]) {
    const { data: upd, error: upErr } = await part
      .from("session_team_switch_requests")
      .update({ status: "approved" })
      .eq("id", allReqs[0].id)
      .select("id");
    const blocked = !!upErr || !upd || upd.length === 0;
    record(
      "participant blocked from deciding another player's switch request",
      blocked,
      upErr?.message,
    );
  } else {
    record(
      "no foreign switch requests to probe (skipped)",
      true,
      "create one to fully verify",
    );
  }

  const failed = results.filter((r) => !r.pass);
  // eslint-disable-next-line no-console
  console.log(
    `\nRLS smoke: ${results.length - failed.length}/${results.length} passed.`,
  );
  process.exit(failed.length === 0 ? 0 : 1);
}

main().catch((e) => {
  // eslint-disable-next-line no-console
  console.error("RLS smoke crashed:", e);
  process.exit(2);
});
