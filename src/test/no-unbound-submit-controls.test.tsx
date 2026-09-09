import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { resolve, join, relative } from "node:path";

/**
 * 004 T016 / contract C6 row 4 (FR-E02): no submit-style control in the club
 * or session surfaces carries a `whileTap` press animation without a bound
 * handler. The shipped bug was a Send `motion.button` with no `onClick`:
 * every tap played a spring and destroyed the message.
 *
 * Scope mirrors the contract: club/session routes + sessions/clubs components.
 * A `whileTap` on a non-submit element (motion.li press feedback, or a
 * motion.div wrapping a bound Link) is inert decoration, not a violation, and
 * is explicitly NOT flagged here.
 */
const SCOPE: string[] = [
  "src/routes/clubs_.$clubId.room.tsx",
  "src/routes/clubs_.$clubId.chat.tsx",
  "src/routes/clubs.$clubId.tsx",
  "src/routes/sessions.$sessionId.tsx",
  "src/routes/sessions_.$sessionId.chat.tsx",
  "src/routes/sessions_.$sessionId.info.tsx",
  "src/routes/sessions.new.tsx",
  "src/routes/_tabs.sessions.tsx",
  "src/components/clubs/ClubCard.tsx",
  "src/components/clubs/detail/ClubPrimaryAction.tsx",
];

function scopeFiles(): string[] {
  const out: string[] = [];
  for (const rel of SCOPE) {
    const abs = resolve(process.cwd(), rel);
    try {
      if (statSync(abs).isFile()) out.push(abs);
    } catch {
      /* route renamed — the missing-file assertion below reports it */
    }
  }
  return out;
}

function dirFiles(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (/session|club|room/i.test(e.name) && e.name.endsWith(".tsx")) out.push(p);
    }
  };
  walk(resolve(process.cwd(), dir));
  return out;
}

/** Opening tags of submit-style controls carrying whileTap but no binding. */
export function findUnboundTapControls(src: string): string[] {
  const bad: string[] = [];
  // A <form onSubmit> binds every type="submit" button inside the file.
  const formBound = /<form[\s\S]*?onSubmit/.test(src);
  // motion.button or plain button with whileTap and no onClick/onSubmit.
  const btnRe = /<(motion\.button|button)\b[^>]*>/g;
  let m: RegExpExecArray | null;
  while ((m = btnRe.exec(src)) !== null) {
    const tag = m[0];
    if (!/whileTap/.test(tag)) continue;
    if (/onClick|onSubmit/.test(tag)) continue;
    if (formBound && /type="submit"/.test(tag)) continue;
    bad.push(tag.slice(0, 120));
  }
  // Submit inputs with whileTap cannot exist (whileTap is a motion prop), but a
  // bare text input in the club room is the T010 composer shape — flagged by
  // T015's render test; echoed here as source truth.
  return bad;
}

describe("004 T016: no unbound submit controls (contract C6 row 4)", () => {
  it("keeps every in-scope route file present (renames must update SCOPE)", () => {
    const missing = SCOPE.filter((rel) => {
      try {
        return !statSync(resolve(process.cwd(), rel)).isFile();
      } catch {
        return true;
      }
    });
    expect(missing, `Scope files missing: ${missing.join(", ")}`).toEqual([]);
  });

  it("has no whileTap submit control without a bound handler in scope", () => {
    const files = [...scopeFiles(), ...dirFiles("src/components/sessions")];
    const violations: string[] = [];
    for (const abs of files) {
      const src = readFileSync(abs, "utf8");
      for (const tag of findUnboundTapControls(src)) {
        violations.push(`${relative(process.cwd(), abs)}: ${tag}`);
      }
    }
    expect(violations, `Unbound tap controls:\n${violations.join("\n")}`).toEqual([]);
  });

  it("club room carries no composer remnants: no input, no Send label", () => {
    const src = readFileSync(resolve(process.cwd(), "src/routes/clubs_.$clubId.room.tsx"), "utf8");
    expect(src, "unbound <input> in club room").not.toMatch(/<input[\s>]/);
    expect(src, "Send control in club room").not.toMatch(/>Send</);
  });

  it("NEGATIVE CONTROL: the predicate bites on an unbound Send and clears bound controls", () => {
    const violating = `<motion.button whileTap={tap} transition={t}>Send</motion.button>`;
    expect(findUnboundTapControls(violating)).toHaveLength(1);
    const boundButton = `<motion.button whileTap={tap} onClick={send}>Send</motion.button>`;
    expect(findUnboundTapControls(boundButton)).toEqual([]);
    // type="submit" inside a <form onSubmit> is bound at the form level.
    const formBound = `<form onSubmit={send}><motion.button whileTap={tap} type="submit">Send</motion.button></form>`;
    expect(findUnboundTapControls(formBound)).toEqual([]);
    // ...but the same button with no form anywhere is still a violation.
    const orphanSubmit = `<div><motion.button whileTap={tap} type="submit">Send</motion.button></div>`;
    expect(findUnboundTapControls(orphanSubmit)).toHaveLength(1);
    // motion.div wrapping a bound Link is decoration, not a submit control.
    const card = `<motion.div whileTap={tap}><Link to="/x">Go</Link></motion.div>`;
    expect(findUnboundTapControls(card)).toEqual([]);
    // Plain press feedback on a non-interactive list item is not submit-style.
    const li = `<motion.li whileTap={tapStrong}>row</motion.li>`;
    expect(findUnboundTapControls(li)).toEqual([]);
  });
});
