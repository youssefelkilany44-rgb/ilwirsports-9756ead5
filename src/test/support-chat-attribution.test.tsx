/**
 * Phase E Task 4 — support chat tells two staff accounts apart.
 *
 * THE DEFECT (SupportChat.tsx): `mine` was `m.sender_role === asRole`, so in
 * the admin view EVERY admin's reply rendered as the viewer's own — two staff
 * accounts indistinguishable.
 *
 * THE FIX: `mine` is `m.sender_id === meId`; a colleague admin's bubble names
 * them (admin view only, separate profiles lookup); the customer side still
 * presents every staff reply as "ILWIR Support" with no personal name.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const SRC = () => readFileSync(join(process.cwd(), "src/components/support/SupportChat.tsx"), "utf8");
const codeOnly = (s: string) =>
  s.replace(/\/\/[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");

describe("Task 4 — support attribution by sender, not role", () => {
  it("mine is computed from sender_id vs the viewer's id", () => {
    expect(codeOnly(SRC())).toMatch(/m\.sender_id\s*===\s*meId/);
  });

  it("NEGATIVE CONTROL: the role-aligned mine is gone", () => {
    expect(codeOnly(SRC())).not.toMatch(/m\.sender_role\s*===\s*asRole/);
  });

  it("colleague admin names render only in the admin view", () => {
    const src = codeOnly(SRC());
    expect(src).toMatch(/asRole\s*===\s*"admin"/);
    expect(src).toMatch(/staffNames\[m\.sender_id\]/);
  });

  it("staff names come from a separate lookup, never a join on the shared messages query", () => {
    const src = codeOnly(SRC());
    expect(src).toMatch(/from\("profiles"\)/);
    // The shared messages query stays a bare select on support_messages.
    expect(src).toMatch(/from\("support_messages"\)\s*\.select\("\*"\)/);
    expect(src).not.toMatch(/support_messages.*profiles|profiles.*support_messages/);
  });

  it("composer prefill exists and never clobbers typed text", () => {
    const src = codeOnly(SRC());
    expect(src).toMatch(/composerPrefill/);
    expect(src).toMatch(/if \(cur\) return cur/);
  });
});
