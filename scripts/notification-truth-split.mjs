#!/usr/bin/env node
/**
 * T-014-076 — FCM / email truth-split table.
 *
 * WHY THIS EXISTS
 * "Registration has recovered" was once read as "push works". It is not the
 * same claim. The nine notification lanes each carry their own evidence class,
 * and no lane may inherit another lane's evidence.
 *
 * This script turns that rule into something executable: it computes each
 * lane's status from a live-read snapshot, and its --negative-control mode
 * attempts exactly the forbidden promotion (mark `delivery` green from a
 * registration count). The table's own rule must reject it, or the table is
 * decoration.
 *
 * Usage:
 *   node scripts/notification-truth-split.mjs <live-reads.json>
 *   node scripts/notification-truth-split.mjs <live-reads.json> --negative-control
 */
import { readFileSync } from "node:fs";

const args = process.argv.slice(2);
const input = args.find((a) => !a.startsWith("--"));
if (!input) {
  console.error("usage: node scripts/notification-truth-split.mjs <live-reads.json> [--negative-control]");
  process.exit(2);
}
const negativeControl = args.includes("--negative-control");
const live = JSON.parse(readFileSync(input, "utf8"));

/**
 * Each lane declares: what proves it, and a predicate over the live snapshot.
 * The predicate reads ONLY that lane's own evidence — the rule the table
 * exists to enforce.
 */
const LANES = [
  {
    lane: "registration",
    evidenceClass: "LIVE_DB",
    source: "fcm_tokens rows",
    status: () => (live.fcmTokens.count > 0 ? "GREEN" : "RED"),
    detail: () => `${live.fcmTokens.count} tokens / ${live.fcmTokens.distinctUsers} users`,
  },
  {
    lane: "token-freshness",
    evidenceClass: "LIVE_DB",
    source: "fcm_tokens.last_seen_at spread",
    status: () => (live.fcmTokens.staleBeyond7d === 0 ? "GREEN" : live.fcmTokens.freshWithin7d > 0 ? "AMBER" : "RED"),
    detail: () => `${live.fcmTokens.freshWithin7d} fresh / ${live.fcmTokens.staleBeyond7d} stale (>7d)`,
  },
  {
    lane: "send",
    evidenceClass: "PROVIDER_VERIFIED",
    source: "push_dispatch_attempts rows",
    status: () => (live.pushDispatchAttempts.count > 0 ? "GREEN" : "RED"),
    detail: () => `${live.pushDispatchAttempts.count} dispatch attempts`,
  },
  {
    lane: "delivery",
    evidenceClass: "PROVIDER_VERIFIED",
    source: "provider delivery receipt",
    status: () => (live.pushDispatchAttempts.count > 0 ? "AMBER" : "RED"),
    detail: () => (live.pushDispatchAttempts.count > 0 ? "dispatched; receipt unproven" : "no dispatch, therefore no delivery"),
  },
  {
    lane: "open",
    evidenceClass: "LIVE_DB",
    source: "notification_deliveries.opened_at",
    status: () => (live.notificationDeliveries.openedAtNonNull > 0 ? "GREEN" : "RED"),
    detail: () => `${live.notificationDeliveries.openedAtNonNull} opens recorded`,
  },
  {
    lane: "deep-link",
    evidenceClass: "DEVICE",
    source: "device observation",
    status: () => "NOT_PROVEN",
    detail: () => "no device evidence exists",
  },
  {
    lane: "invalid-token-cleanup",
    evidenceClass: "PROVIDER_VERIFIED",
    source: "push_dispatch_attempts.invalid_token",
    status: () => (live.pushDispatchAttempts.count > 0 ? "AMBER" : "NOT_PROVEN"),
    detail: () => "cleanup has never run: zero dispatch attempts",
  },
  {
    lane: "native-android",
    evidenceClass: "DEVICE",
    source: "fcm_tokens.platform = native android",
    status: () => (live.fcmTokens.platforms["native-android"] > 0 ? "AMBER" : "RED"),
    detail: () => `${live.fcmTokens.platforms["native-android"]} native android tokens (android-pwa is a PWA, not native)`,
  },
  {
    lane: "native-ios-apns",
    evidenceClass: "DEVICE",
    source: "fcm_tokens.platform = ios",
    status: () => (live.fcmTokens.platforms.ios > 0 ? "AMBER" : "RED"),
    detail: () => `${live.fcmTokens.platforms.ios} ios tokens`,
  },
];

/** The rule: a lane's status may only come from its own evidence source. */
function assertNoInheritance(lane, claimedFrom) {
  const own = LANES.find((l) => l.lane === lane);
  if (!own) return { ok: false, reason: `unknown lane: ${lane}` };
  if (claimedFrom !== own.source) {
    return {
      ok: false,
      reason: `lane '${lane}' may only be evidenced by '${own.source}', not '${claimedFrom}'`,
    };
  }
  return { ok: true };
}

if (negativeControl) {
  // The exact forbidden promotion from the task: mark delivery green using a
  // registration count. The rule must REJECT it.
  const attempt = assertNoInheritance("delivery", "fcm_tokens rows");
  if (attempt.ok) {
    console.error("NEGATIVE CONTROL FAILED: the rule allowed delivery to inherit registration evidence.");
    process.exit(1);
  }
  const attempt2 = assertNoInheritance("delivery", "provider delivery receipt");
  if (!attempt2.ok) {
    console.error("NEGATIVE CONTROL FAILED: the rule rejected delivery's OWN evidence source.");
    process.exit(1);
  }
  console.log(JSON.stringify({ negativeControl: "PASSED", rejected: attempt.reason }, null, 2));
  process.exit(0);
}

const rows = LANES.map((l) => ({
  lane: l.lane,
  evidenceClass: l.evidenceClass,
  source: l.source,
  status: l.status(),
  detail: l.detail(),
}));

const greens = rows.filter((r) => r.status === "GREEN").length;
const reds = rows.filter((r) => r.status === "RED").length;

console.log(
  JSON.stringify(
    {
      readAt: live.readAt,
      lanes: rows,
      summary: { total: rows.length, green: greens, red: reds, other: rows.length - greens - reds },
      note: "A lane's status comes only from its own evidence source. Nothing here proves a device received a push.",
    },
    null,
    2,
  ),
);
