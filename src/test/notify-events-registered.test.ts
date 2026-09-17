import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { resolve, join } from "node:path";
import { NOTIFICATION_EVENTS } from "@/lib/notification-events";

/**
 * Invariant: every literal `event:` name passed to notifyUsers / notifySafe /
 * notifyAdmins must resolve in NOTIFICATION_EVENTS, otherwise the email
 * fallback leg is silently skipped for zero-device recipients (the exact
 * mechanism of the session-confirmation silence and the 28-name drift fixed
 * in wave 7). Only string-literal event names are checked; dynamic
 * constructions (ternaries, args passthrough) are covered by review.
 *
 * Telemetry/analytics `event:` params (banner impressions, mosque metrics)
 * and ledger recordStoreEvent calls are NOT notifications and are excluded
 * by only scanning files that import a notify dispatcher.
 */
const ROOT = resolve(process.cwd(), "src");
const registered = new Set(NOTIFICATION_EVENTS.map((e) => e.event));

function filesUsingNotify(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, name.name);
    if (name.isDirectory()) {
      if (name.name === "test") continue;
      filesUsingNotify(p, out);
    } else if (/\.functions\.ts$|\.server\.ts$|hitpay\.ts$/.test(name.name)) {
      const src = readFileSync(p, "utf8");
      if (
        src.includes("notifyUsers({") ||
        src.includes("notifySafe({") ||
        src.includes("notifyAdmins({") ||
        src.includes("safeNotify({")
      ) {
        out.push(p);
      }
    }
  }
  return out;
}

describe("every notify event resolves in the registry", () => {
  it("no literal notify event name is missing from NOTIFICATION_EVENTS", () => {
    const missing: string[] = [];
    for (const file of filesUsingNotify(join(ROOT, "lib"))) {
      const src = readFileSync(file, "utf8");
      // Walk each notify block; a block runs to the closing "});" of the call.
      let i = 0;
      while (i < src.length) {
        const m = /(notifyUsers|notifySafe|notifyAdmins|safeNotify)\(\{/.exec(
          src.slice(i),
        );
        if (!m || m.index === undefined) break;
        const start = i + m.index;
        const block = src.slice(start, start + 1500);
        const ev = /event:\s*"([a-z_]+)"/.exec(block);
        if (ev && !registered.has(ev[1])) {
          missing.push(`${ev[1]} (${file.replace(ROOT + "\\", "")})`);
        }
        i = start + 14;
      }
    }
    expect(missing).toEqual([]);
  });
});
