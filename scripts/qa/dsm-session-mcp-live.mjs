#!/usr/bin/env node
/**
 * Spec 022 T164 — guarded host-session MCP runner.
 *
 * The default is a no-network plan. A Phase D run creates a future private
 * `[QA]` free session, verifies it through the host tools, cancels it through
 * the normal preview/confirmation flow, then uses the guarded never-used
 * delete flow to remove the test row. Cancellation sends the app's normal
 * notification/email to the test host; the extra opt-in below is required.
 * This API has no session archive operation, so the runner reports cancel +
 * delete explicitly and never describes a deleted session as archived.
 */
import { assert, createMcpClient, getRunMode, shortId } from "./dsm-mcp-client.mjs";

function required(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required when --run is used.`);
  return value;
}

function readSetup() {
  if (process.env.PHASE_D !== "1") throw new Error("--run requires PHASE_D=1; Phase B only prints the plan.");
  if (process.env.PHASE_D_ALLOW_SESSION_CANCELLATION !== "1") {
    throw new Error("Session cancellation sends the normal QA-host notification/email; set PHASE_D_ALLOW_SESSION_CANCELLATION=1 only for an approved run.");
  }
  const venueConfirmed = process.env.DSM_SESSION_VENUE_CONFIRMED === "1";
  if (!venueConfirmed) throw new Error("Set DSM_SESSION_VENUE_CONFIRMED=1 only after a host confirms the configured QA venue.");
  const venueName = required("DSM_SESSION_VENUE_NAME");
  const venueAddress = required("DSM_SESSION_VENUE_ADDRESS");
  const sport = required("DSM_SESSION_SPORT");
  const playFormat = required("DSM_SESSION_PLAY_FORMAT");
  const lat = Number(required("DSM_SESSION_VENUE_LAT"));
  const lng = Number(required("DSM_SESSION_VENUE_LNG"));
  assert(Number.isFinite(lat) && lat >= -90 && lat <= 90, "DSM_SESSION_VENUE_LAT must be between -90 and 90.");
  assert(Number.isFinite(lng) && lng >= -180 && lng <= 180, "DSM_SESSION_VENUE_LNG must be between -180 and 180.");
  const start = new Date(Date.now() + 7 * 86_400_000);
  const startAt = start.toISOString();
  const endAt = new Date(start.getTime() + 60 * 60_000).toISOString();
  return {
    answers: {
      title: `[QA] DSM session ${shortId()}`,
      description: "[QA] Private free session fixture created and cleaned up by the Spec 022 Phase D runner.",
      sport,
      start_at: startAt,
      end_at: endAt,
      venue_name: venueName,
      venue_address: venueAddress,
      venue_confirmed: true,
      venue_type: "indoor",
      lat,
      lng,
      capacity: 2,
      host_plays: true,
      fee_mode: "free",
      play_format: playFormat,
      game_template: "casual",
      gender: "mixed",
      min_skill: "any",
      visibility: "private",
    },
  };
}

function allSessions(data) {
  return [...(data.upcoming ?? []), ...(data.recent ?? [])];
}

async function listFixture(client, title) {
  const data = await client.call("host_list_my_sessions", { recent_days: 90, limit: 50 });
  return allSessions(data).filter((row) => row.title === title);
}

async function resolveSession(client, fixture) {
  if (fixture.id) return fixture;
  const matches = await listFixture(client, fixture.title);
  if (matches.length === 0) return null;
  assert(matches.length === 1, `Found multiple session rows for [QA] title ${fixture.title}; refusing to choose one.`);
  fixture.id = matches[0].id;
  return fixture;
}

async function cleanSession(client, fixture) {
  const current = await resolveSession(client, fixture);
  if (!current) {
    fixture.deleted = true;
    return;
  }

  const roster = await client.call("host_get_roster", { session_id: current.id });
  assert(roster.title === fixture.title, `Roster read-back did not match [QA] session ${current.id}.`);
  assert(Array.isArray(roster.players) && roster.players.length === 1 && roster.players[0]?.is_host === true,
    `[QA] session ${current.id} has a non-host or extra roster entry; refusing to notify or delete it.`);

  let sessions = await listFixture(client, fixture.title);
  let row = sessions.find((candidate) => candidate.id === current.id);
  assert(row, `[QA] session ${current.id} disappeared before cleanup; re-check its final state.`);
  assert(
    Number.isFinite(Date.parse(row.start_at)) && Date.parse(row.start_at) > Date.now(),
    `[QA] session ${current.id} is no longer in the future; refusing cleanup.`,
  );
  if (row.status !== "cancelled") {
    const cancelPreview = await client.call("host_cancel_session", {
      session_id: current.id,
      reason: "host",
      note: "[QA] Automated Phase D runner cleanup.",
      dry_run: true,
    });
    assert(cancelPreview.would_cancel?.title === fixture.title && cancelPreview.would_cancel?.paid_session === false,
      `Cancel preview did not match the free [QA] fixture ${current.id}.`);
    const confirmation = await client.call("host_cancel_session", {
      session_id: current.id,
      reason: "host",
      note: "[QA] Automated Phase D runner cleanup.",
      confirm: false,
    });
    assert(confirmation.confirmation_required === true && confirmation.would_cancel?.title === fixture.title,
      `Cancel confirmation preview did not match [QA] fixture ${current.id}.`);
    try {
      const cancelled = await client.call("host_cancel_session", {
        session_id: current.id,
        reason: "host",
        note: "[QA] Automated Phase D runner cleanup.",
        confirm: true,
      });
      assert(cancelled.cancelled === true && cancelled.session_id === current.id, `Cancel did not confirm [QA] fixture ${current.id}.`);
      fixture.cancelled = true;
    } catch (error) {
      // A lost confirmation response is recoverable only by reading the actual
      // host list; the runner never assumes a cancelled result.
      sessions = await listFixture(client, fixture.title).catch(() => []);
      row = sessions.find((candidate) => candidate.id === current.id);
      if (row?.status !== "cancelled") throw error;
      fixture.cancelled = true;
    }
  } else {
    fixture.cancelled = true;
  }

  // Refresh the host-scoped list and roster after cancellation. The delete
  // authority then re-checks every history table and the future start time.
  sessions = await listFixture(client, fixture.title);
  assert(sessions.length === 1, `Cleanup gap: cancelled [QA] session ${current.id} is not uniquely present in the host list.`);
  row = sessions[0];
  assert(row.id === current.id && row.title === fixture.title && row.status === "cancelled",
    `Cleanup gap: [QA] session ${current.id} is not the same cancelled host-owned fixture.`);
  assert(Number.isFinite(Date.parse(row.start_at)) && Date.parse(row.start_at) > Date.now(),
    `Cleanup gap: cancelled [QA] session ${current.id} is no longer in the future and will be retained.`);
  const freshRoster = await client.call("host_get_roster", { session_id: current.id });
  assert(freshRoster.title === fixture.title && Array.isArray(freshRoster.players) &&
    freshRoster.players.length === 1 && freshRoster.players[0]?.is_host === true,
    `Cleanup gap: cancelled [QA] session ${current.id} has history beyond its own host and will be retained.`);

  let deletionPreview;
  try {
    deletionPreview = await client.call("host_delete_session", { session_id: current.id, dry_run: true });
  } catch {
    throw new Error(`Cleanup gap: [QA] session ${current.id} is cancelled but the never-used deletion guard refused it; retained for host review.`);
  }
  // host_list_my_sessions is scoped by host_id = the authenticated caller; the
  // delete preview returns the same fresh row's host_id. Require both views to
  // describe the unique fixture before the server's history guard is trusted.
  assert(
    deletionPreview.deletable === true &&
      deletionPreview.would_delete?.title === fixture.title &&
      deletionPreview.would_delete?.host_id &&
      deletionPreview.would_delete?.status === "cancelled" &&
      Number.isFinite(Date.parse(deletionPreview.would_delete?.start_at)) &&
      Date.parse(deletionPreview.would_delete.start_at) > Date.now(),
    `Cleanup gap: cancelled [QA] session ${current.id} failed the fresh host-owned/future/never-used deletion guard; retained for host review.`,
  );
  const deleted = await client.call("host_delete_session", { session_id: current.id, confirm: true });
  assert(deleted.deleted === true && deleted.session_id === current.id, `Guarded deletion did not confirm [QA] fixture ${current.id}.`);
  const remaining = await listFixture(client, fixture.title);
  assert(!remaining.some((candidate) => candidate.id === current.id), `[QA] session ${current.id} is still present after deletion.`);
  fixture.deleted = true;
}

async function main() {
  const mode = getRunMode(process.argv.slice(2));
  if (mode === "dry-run") {
    console.log("DSM SESSION MCP — planned real checks:");
    console.log("  create a future private free [QA] session, verify the host list/roster, soft-archive (cancel via host_cancel_session / admin_qa_data_cleanup), then guarded-delete never-used fixture and verify absence");
    console.log("  cancellation sends normal notification/email to the configured test host; no other roster entries are permitted");
    console.log("DRY RUN (Phase B): no network calls or writes; NOT EXECUTED and no pass is claimed.");
    console.log("Run later with --run, PHASE_D=1, PHASE_D_ALLOW_SESSION_CANCELLATION=1, a host token, and confirmed QA venue values set privately.");
    return;
  }

  const setup = readSetup();
  const client = await createMcpClient({ endpointEnv: "DSM_SESSION_MCP_URL", tokenEnv: "DSM_SESSION_ACCESS_TOKEN" });
  const fixture = { title: setup.answers.title, id: null, cancelled: false, deleted: false };
  let failure;
  try {
    let preview;
    try {
      preview = await client.call("host_create_session", setup.answers);
    } catch (error) {
      const matches = await listFixture(client, fixture.title).catch(() => []);
      if (matches.length !== 1) throw error;
      fixture.id = matches[0].id;
      preview = null;
    }
    if (preview) {
      assert(preview.status === "ready_to_confirm" && typeof preview.confirm_token === "string",
        `Session preview did not reach ready_to_confirm for ${fixture.title}; no fixture was confirmed.`);
      try {
        const created = await client.call("host_create_session", { ...setup.answers, confirm_token: preview.confirm_token });
        assert(created.status === "created" && typeof created.session_id === "string", "Session create did not return a created [QA] fixture.");
        fixture.id = created.session_id;
      } catch (error) {
        const matches = await listFixture(client, fixture.title).catch(() => []);
        if (matches.length !== 1) throw error;
        fixture.id = matches[0].id;
      }
    }
    assert(fixture.id, `Could not identify the created [QA] session ${fixture.title}.`);

    const createdRows = await listFixture(client, fixture.title);
    const createdRow = createdRows.find((row) => row.id === fixture.id);
    assert(createdRows.length === 1 && createdRow?.status !== "cancelled", `Host-list read-back did not verify one active [QA] fixture ${fixture.id}.`);
    const roster = await client.call("host_get_roster", { session_id: fixture.id });
    assert(roster.title === fixture.title && roster.host_on_roster === true,
      `Roster read-back did not verify the host on [QA] fixture ${fixture.id}.`);
    assert(Array.isArray(roster.players) && roster.players.length === 1 && roster.players[0]?.is_host === true,
      `[QA] fixture ${fixture.id} has another roster entry; cancellation is refused.`);
    console.log("CHECKED: [QA] session creation and host roster were read back through MCP.");

    await cleanSession(client, fixture);
    console.log("CHECKED: [QA] session was cancelled through confirmation and removed through guarded deletion.");
  } catch (error) {
    failure = error instanceof Error ? error.message : "Session MCP runner failed; details are redacted.";
  } finally {
    if (!fixture.deleted) {
      try {
        await cleanSession(client, fixture);
        console.log(`CLEANUP: cancelled if needed and guarded-deleted [QA] session ${fixture.id ?? fixture.title}.`);
      } catch {
        failure ??= fixture.id
          ? fixture.cancelled
            ? `Cleanup gap: [QA] session ${fixture.id} remains cancelled because the guarded never-used deletion could not be verified; host review is needed.`
            : `Cleanup could not verify [QA] session ${fixture.id}; it may remain active or cancelled and needs host review.`
          : `Cleanup could not resolve [QA] session title ${fixture.title}; check for a created row before retrying.`;
      }
    }
  }

  if (failure) throw new Error(failure);
  assert(fixture.deleted, `[QA] session ${fixture.id} was not removed by the runner.`);
  console.log("PASS (remote MCP calls executed): one private free [QA] session was created, cancelled, guarded-deleted, and verified absent.");
}

main().catch((error) => {
  console.error(`FAILED: ${error instanceof Error ? error.message : "Session MCP runner failed; details are redacted."}`);
  process.exitCode = 1;
});
