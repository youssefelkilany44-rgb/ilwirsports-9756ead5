/**
 * UI parity guard: every remaining session communication surface must show
 * the same `actionDisabledReason` string when the session is locked or
 * cancelled. If a future refactor introduces a bespoke tooltip or banner,
 * this test fails and points at the offending file.
 *
 * The check is source-level (readFileSync + regex) because the surfaces are
 * spread across sheets, modals, session cards, and the join CTA — mounting
 * each one with its real props would require full query-client fixtures.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { LOCK_REASONS, sessionLockCopy } from "@/lib/session-lock-copy";

const SURFACES = [
  "src/components/sessions/ManageSessionSheet.tsx",
  "src/components/sessions/SessionInvitesSection.tsx",
  "src/components/cards/PremiumSessionCard.tsx",
  // T084 extraction moved the join CTA (and its lock-reason rendering) out of
  // the route into SessionDetailActionBar, which imports sessionLockCopy. The
  // route itself renders no lock copy, so it is not a surface; the action bar
  // is. (The second test below would catch any inline copy in either file.)
  "src/components/sessions/SessionDetailActionBar.tsx",
];

const FORBIDDEN_INLINE = [
  // Historical hard-coded copy variants that must never come back.
  "Joins are closed",
  "Session locked",
  "This session is locked",
  "Session has been cancelled",
];

describe("session communication UI — lock copy parity", () => {
  it("every surface imports sessionLockCopy from session-lock-copy", () => {
    const offenders: string[] = [];
    for (const rel of SURFACES) {
      const src = readFileSync(resolve(process.cwd(), rel), "utf8");
      if (!/from ["']@\/lib\/session-lock-copy["']/.test(src)) {
        offenders.push(rel);
      }
    }
    expect(
      offenders,
      `These surfaces don't import from @/lib/session-lock-copy — ` +
        `use sessionLockCopy() so tooltips/banners stay in sync:\n  ${offenders.join("\n  ")}`,
    ).toEqual([]);
  });

  it("no surface hard-codes a legacy lock/cancel copy string", () => {
    const offenders: Array<{ file: string; phrase: string }> = [];
    for (const rel of SURFACES) {
      const src = readFileSync(resolve(process.cwd(), rel), "utf8");
      for (const phrase of FORBIDDEN_INLINE) {
        if (src.includes(phrase)) offenders.push({ file: rel, phrase });
      }
    }
    expect(
      offenders,
      "Legacy hard-coded lock copy found — route through sessionLockCopy:\n" +
        offenders.map((o) => `  ${o.file}  →  "${o.phrase}"`).join("\n"),
    ).toEqual([]);
  });

  it("sessionLockCopy exposes the same canonical strings LOCK_REASONS defines", () => {
    const locked = sessionLockCopy({ joins_locked: true, status: "scheduled" }, "player");
    expect(locked.reasonFor("postNote")).toBe(LOCK_REASONS.locked.postNote);
    expect(locked.reasonFor("createInvite")).toBe(LOCK_REASONS.locked.createInvite);
    expect(locked.reasonFor("shareInvite")).toBe(LOCK_REASONS.locked.shareInvite);

    const cancelled = sessionLockCopy({ joins_locked: false, status: "cancelled" }, "player");
    expect(cancelled.reasonFor("postNote")).toBe(LOCK_REASONS.cancelled.postNote);
    expect(cancelled.reasonFor("createInvite")).toBe(LOCK_REASONS.cancelled.createInvite);
    expect(cancelled.reasonFor("shareInvite")).toBe(LOCK_REASONS.cancelled.shareInvite);
  });
});
