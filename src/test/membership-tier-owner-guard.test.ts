/**
 * `get_active_membership_tier` must only resolve the caller's own tier.
 *
 * THE GAP
 *
 * The function takes the user id as an ARGUMENT and never compared it to the
 * caller. 20260914060000 revoked `anon`, which stopped anonymous enumeration,
 * but left `authenticated` in place (deliberately — the app calls it with the
 * caller's own token, and membership failing closed is what stops a paid member
 * being treated as Free). So any signed-in member could still pass somebody
 * else's id and read their tier — customer intelligence about who is paying.
 *
 * THE INVARIANT THIS PINS
 *
 *   caller is service_role (auth.uid() IS NULL)  -> may resolve any id
 *   caller is a user                             -> may resolve ONLY their own id
 *
 * The migration is checked structurally, and the guard is ALSO modelled as a
 * pure function so the decision itself is exercised rather than just grepped.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const MIGRATION = "supabase/migrations/20260914070000_membership_tier_owner_guard.sql";
const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const sql = read(MIGRATION);

/**
 * Pure model of the guard, mirroring the SQL exactly:
 *   if auth.uid() is not null and _user_id is distinct from auth.uid()
 *     then raise NOT_MEMBERSHIP_OWNER
 */
function guardAllows(callerUid: string | null, requestedUid: string): boolean {
  if (callerUid === null) return true; // service_role / server context
  return requestedUid === callerUid;
}

describe("membership tier owner guard — decision", () => {
  it("lets a caller read their OWN tier", () => {
    expect(guardAllows("user-a", "user-a")).toBe(true);
  });

  it("REFUSES a caller reading somebody else's tier", () => {
    // The whole point. Before this migration this returned the other user's tier.
    expect(guardAllows("user-a", "user-b")).toBe(false);
  });

  it("lets service_role resolve any id (auth.uid() is null)", () => {
    // Server-side callers and tests run with no JWT. Blocking them would break
    // every admin and cron path that legitimately resolves a member.
    expect(guardAllows(null, "user-a")).toBe(true);
    expect(guardAllows(null, "user-b")).toBe(true);
  });

  it("is not fooled by an empty-string uid", () => {
    // `auth.uid()` returns null when unauthenticated, but a guard written as
    // `_user_id <> auth.uid()` would be NULL (not true) for a null caller and
    // silently ALLOW the read. That is why the SQL uses `is distinct from`.
    // Empty string is not null, so it must be treated as a real caller.
    expect(guardAllows("", "")).toBe(true);
    expect(guardAllows("", "user-a")).toBe(false);
  });
});

describe("membership tier owner guard — migration structure", () => {
  it("uses a null-safe comparison, not `<>`", () => {
    // `_user_id <> auth.uid()` evaluates to NULL when auth.uid() is null, and a
    // NULL condition does not raise — so a `<>` guard would silently allow the
    // unauthenticated path it was written to protect. `is distinct from` is
    // null-safe and is what the migration must use.
    expect(sql).toMatch(/is\s+distinct\s+from\s+auth\.uid\(\)/i);
    expect(sql).not.toMatch(/_user_id\s*<>\s*auth\.uid\(\)/i);
  });

  it("checks that the caller is authenticated before comparing", () => {
    expect(sql).toMatch(/auth\.uid\(\)\s+is\s+not\s+null/i);
  });

  it("raises a named error rather than returning a misleading tier", () => {
    // Returning NULL would be indistinguishable from "this user is Free", which
    // is the exact failure the membership layer was built to prevent.
    expect(sql).toMatch(/raise\s+exception\s+'NOT_MEMBERSHIP_OWNER'/i);
  });

  it("preserves the original tier-resolution semantics exactly", () => {
    // A guard is worthless if it changes the answer for legitimate callers.
    expect(sql).toMatch(/status\s+in\s*\(\s*'active'\s*,\s*'cancelled'\s*\)/i);
    expect(sql).toMatch(/period_end\s+is\s+null\s+or\s+period_end\s*>\s*now\(\)/i);
    expect(sql).toMatch(/when\s+'elite'\s+then\s+4/i);
    expect(sql).toMatch(/when\s+'pro'\s+then\s+3/i);
    expect(sql).toMatch(/when\s+'plus'\s+then\s+2/i);
    expect(sql).toMatch(/period_end\s+desc\s+nulls\s+last/i);
    expect(sql).toMatch(/limit\s+1/i);
  });

  it("keeps the same signature and return type, so grants carry over", () => {
    expect(sql).toMatch(
      /function\s+public\.get_active_membership_tier\(_user_id\s+uuid\)\s*returns\s+membership_tier/i,
    );
    expect(sql).toMatch(/security\s+definer/i);
  });

  it("is idempotent — create OR REPLACE, not create", () => {
    expect(sql).toMatch(/create\s+or\s+replace\s+function/i);
  });

  it("revokes anon but KEEPS authenticated", () => {
    // Revoking `authenticated` would break membership.functions.ts, which calls
    // this with the caller's own token. That would take the whole membership
    // read path down — a worse outcome than the gap being closed.
    expect(sql).toMatch(/revoke\s+execute\s+on\s+function\s+public\.get_active_membership_tier\(uuid\)\s+from\s+anon/i);
    expect(sql).toMatch(/to\s+authenticated\s*,\s*service_role/i);
  });

  it("touches no data", () => {
    const withoutComments = sql.replace(/--[^\n]*/g, "");
    expect(withoutComments).not.toMatch(/\b(insert\s+into|update\s+public|delete\s+from|truncate|drop\s+table)\b/i);
  });
});
