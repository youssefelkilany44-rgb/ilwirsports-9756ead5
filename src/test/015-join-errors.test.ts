/**
 * Spec 015 T062 / FR-F04 — join_session lifecycle guard + mapped errors.
 *
 * The RPC raises stable, machine-readable refusal codes (SESSION_CLOSED,
 * SESSION_LOCKED, PHONE_REQUIRED, CATEGORY_RESTRICTED) instead of English
 * sentences. The server function maps a code to its own copy and never forwards
 * the raw `error.message` for a known refusal; the client renders the localised
 * copy. The RPC contract (row lock, capacity math, waitlist outcome) is
 * unchanged — a full session is a SUCCESSFUL join returning 'waitlist'.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  JOIN_REFUSAL_CODES,
  JOIN_REFUSAL_I18N_KEY,
  isJoinRefusalCode,
  mapJoinRefusal,
} from "@/lib/sessions/join-refusal";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

const SESSIONS_FN = read("src/lib/sessions.functions.ts");
const SESSION_ROUTE = read("src/routes/sessions.$sessionId.tsx");
const MIGRATION = read("supabase/migrations/20261003106000_competition_ops.sql");
const I18N = read("src/lib/i18n.tsx");

describe("T062 join refusal codes (FR-F04)", () => {
  it("maps every stable RPC code to its own copy and ignores everything else", () => {
    for (const code of JOIN_REFUSAL_CODES) {
      const mapped = mapJoinRefusal(`P0001: ${code}`);
      expect(mapped?.error).toBe(code);
      expect(mapped?.message).toBeTruthy();
      // The message is our copy, never the bare code.
      expect(mapped?.message).not.toContain(code);
    }
    // Private / approval refusals are NOT lifecycle codes and keep their
    // existing handling.
    expect(mapJoinRefusal("Host approval required to join this private session")).toBeNull();
    expect(
      mapJoinRefusal("This is a private session - an invite is required to join"),
    ).toBeNull();
    expect(mapJoinRefusal(undefined)).toBeNull();
    expect(mapJoinRefusal(new Error("something else"))).toBeNull();
  });

  it("extracts a code from an Error and from an object with a message", () => {
    expect(mapJoinRefusal(new Error("boom SESSION_LOCKED"))?.error).toBe("SESSION_LOCKED");
    expect(mapJoinRefusal({ message: "PHONE_REQUIRED" })?.error).toBe("PHONE_REQUIRED");
  });

  it("maps the live English refusal sentences (20261206 rebuild regression) to codes", () => {
    expect(
      mapJoinRefusal("P0001: Add your number before joining your first session")?.error,
    ).toBe("PHONE_REQUIRED");
    expect(
      mapJoinRefusal("Set your category in your profile to join this session")?.error,
    ).toBe("CATEGORY_RESTRICTED");
    expect(mapJoinRefusal("This session has a player restriction")?.error).toBe(
      "CATEGORY_RESTRICTED",
    );
    expect(mapJoinRefusal("Joins are locked for this session")?.error).toBe("SESSION_LOCKED");
    expect(mapJoinRefusal("Session is closed or has ended")?.error).toBe("SESSION_CLOSED");
    // Non-refusal errors still fall through untouched.
    expect(mapJoinRefusal("duplicate key value violates unique constraint")).toBeNull();
  });

  it("isJoinRefusalCode accepts only the four codes", () => {
    expect(isJoinRefusalCode("SESSION_CLOSED")).toBe(true);
    expect(isJoinRefusalCode("JOIN_FAILED")).toBe(false);
    expect(isJoinRefusalCode(undefined)).toBe(false);
    expect(isJoinRefusalCode("SESSION_FULL_WAITLISTED")).toBe(false);
  });

  it("the server fn maps a refusal and never forwards the raw RPC message for it", () => {
    const join = SESSIONS_FN.slice(SESSIONS_FN.indexOf("export const joinSession ="));
    expect(join).toContain("mapJoinRefusal(error.message)");
    expect(join).toContain("if (refusal) return { status: null, ...refusal };");
    // The pre-RPC guard already returns the SESSION_CLOSED code, not a sentence.
    expect(join).toContain('error: "SESSION_CLOSED"');
  });

  it("the client maps the refusal code to i18n, not the raw string", () => {
    expect(SESSION_ROUTE).toContain("const refusalCode: unknown = r.error;");
    expect(SESSION_ROUTE).toContain("if (isJoinRefusalCode(refusalCode))");
    expect(SESSION_ROUTE).toContain("JOIN_REFUSAL_I18N_KEY[refusalCode]");
  });

  it("the migration raises the four codes and rewrites the English anchors", () => {
    for (const code of JOIN_REFUSAL_CODES) expect(MIGRATION).toContain(code);
    // Reads the LIVE definition and only rewrites the RAISE lines.
    expect(MIGRATION).toContain("ILWIR_JOIN_LIFECYCLE_GUARD_V1");
    expect(MIGRATION).toContain("pg_get_functiondef('public.join_session(uuid)'::regprocedure)");
    // Post-condition: no English refusal may survive.
    expect(MIGRATION).toContain("an English refusal survived");
    // A full session is not an error.
    expect(MIGRATION).toContain("SESSION_FULL_WAITLISTED is deliberately NOT raised");
  });

  it("every refusal has an i18n key in all seven locales", () => {
    for (const code of JOIN_REFUSAL_CODES) {
      const key = JOIN_REFUSAL_I18N_KEY[code];
      const count = I18N.split(`"${key}"`).length - 1;
      expect(count, `${key} must exist once per locale`).toBe(7);
    }
  });
});
