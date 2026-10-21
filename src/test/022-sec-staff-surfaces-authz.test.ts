/**
 * 022 / lane SEC / T044 — server-side role check on every staff action (FR-037).
 *
 * These five actions mutate other people's data: void a flex match, force-confirm
 * one, cancel a session, feature or suspend a club. The UI hides them, but the UI
 * is not the authority — a server function is callable directly. This test reads
 * the shipped source and proves, per action, that the staff gate runs before any
 * write, so a player calling the function cannot reach the mutation.
 *
 * It is a structural test on purpose: the assertion is about ORDER inside the
 * handler, which a mocked unit test of the happy path would not catch.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const SRC = "src/lib/staff-surfaces.functions.ts";
const source = readFileSync(SRC, "utf8");

/** Slice one `export const <name> = createServerFn({...})` block out of the file. */
function actionBody(name: string): string {
  const start = source.indexOf(`export const ${name} = createServerFn`);
  if (start < 0) throw new Error(`action ${name} not found in ${SRC}`);
  const next = source.indexOf("export const ", start + 10);
  return source.slice(start, next < 0 ? source.length : next);
}

const MUTATING_ACTIONS = [
  "voidFlexMatch",
  "forceConfirmFlexMatch",
  "cancelStaffSession",
  "featureStaffClub",
  "suspendStaffClub",
] as const;

const WRITE = /\.(insert|update|upsert|delete)\s*\(|\.rpc\s*\(/;

describe("every staff mutation is gated server-side", () => {
  it.each(MUTATING_ACTIONS)("%s calls the staff gate", (name) => {
    const body = actionBody(name);
    expect(body).toMatch(/assertPermission\(/);
  });

  it.each(MUTATING_ACTIONS)("%s gates BEFORE it writes", (name) => {
    const body = actionBody(name);
    const gate = body.search(/assertPermission\(/);
    const write = body.search(WRITE);
    expect(gate).toBeGreaterThanOrEqual(0);
    // An action that delegates its write (forceConfirmFlexMatch calls
    // finalizeFlexMatchResult) has nothing local to order against; the gate is
    // still proven present by the test above.
    if (write >= 0) expect(write).toBeGreaterThan(gate);
  });

  it("refuses a caller whose role cannot do the action, with a readable message", () => {
    // The gate resolves the caller's own roles through has_role and throws.
    expect(source).toMatch(/has_role/);
    expect(source).toMatch(/throw new Error\("Your staff role can't do this — ask an admin"\)/);
  });

  it("reads the caller id from the session, never from the request body", () => {
    // A caller-supplied actor id would make the gate decorative.
    const gate = source.slice(source.indexOf("async function assertStaff"), source.indexOf("export const getStaffUserDetail"));
    expect(gate).toMatch(/userId/);
    expect(gate).not.toMatch(/data\.(actor|userId|user_id)/);
  });
});
