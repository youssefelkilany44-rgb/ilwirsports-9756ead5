/**
 * Sticky action bars on detail routes (no bottom nav) must:
 *   1. lift above the on-screen keyboard via --kb-inset
 *   2. clear iOS/Android home-indicator via env(safe-area-inset-bottom)
 *
 * Regression guard: previously the session info page pinned join/leave CTAs
 * at `bottom-0` with a flat `py-3`, hiding them behind the keyboard and the
 * iPhone home indicator.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const ROUTES_DIR = "src/routes";

function readRoute(name: string) {
  return readFileSync(join(ROUTES_DIR, name), "utf8");
}

describe("session info sticky action bars", () => {
  const src = readRoute("sessions_.$sessionId.info.tsx");

  it("never pins a sticky CTA at raw bottom-0 (would hide behind keyboard / home indicator)", () => {
    expect(src).not.toMatch(
      /className="fixed inset-x-0 bottom-0 [^"]*backdrop-blur-2xl"/,
    );
  });

  it("uses --kb-inset so the bar lifts above the on-screen keyboard", () => {
    expect(src).toMatch(/var\(--kb-inset, 0px\)/);
  });

  it("uses env(safe-area-inset-bottom) so the bar clears the home indicator", () => {
    expect(src).toMatch(/env\(safe-area-inset-bottom\)/);
  });

  it("tags the bars with data-session-action-bar for E2E targeting", () => {
    const matches = src.match(/data-session-action-bar/g) ?? [];
    // One for join/leave, one for past-session notice.
    expect(matches.length).toBeGreaterThanOrEqual(2);
  });
});

describe("repository-wide: app routes don't hand-roll bottom-0 sticky CTAs", () => {
  // Allow-list: routes that legitimately render at viewport bottom-0 (the
  // bottom nav itself, modal drawers, full-screen sheets handled separately).
  const ALLOW = new Set<string>([]);

  it("flags any new fixed inset-x-0 bottom-0 sticky bar in src/routes", () => {
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full);
          continue;
        }
        if (!entry.name.endsWith(".tsx")) continue;
        if (ALLOW.has(full)) continue;
        const content = readFileSync(full, "utf8");
        // Match the exact anti-pattern: a fixed bar pinned at bottom-0 with
        // backdrop blur (sticky CTA shape). Plain `bottom-0` on a flex column
        // is allowed.
        if (
          /className="[^"]*\bfixed\b[^"]*\binset-x-0\b[^"]*\bbottom-0\b[^"]*\bbackdrop-blur/.test(
            content,
          )
        ) {
          offenders.push(full);
        }
      }
    };
    walk(ROUTES_DIR);
    expect(offenders).toEqual([]);
  });
});
