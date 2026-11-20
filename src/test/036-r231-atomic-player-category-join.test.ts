// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

// Exercise the actual serverFn handler, not a copy of its logic. The mocks
// remove only TanStack's request transport and the authenticated middleware.
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const chain: Record<string, any> = {};
    chain.middleware = () => chain;
    chain.inputValidator = () => chain;
    chain.handler = (handler: (...args: any[]) => unknown) => handler;
    return chain;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({
  requireSupabaseAuth: () => ({}),
}));
import { getMyCategory, saveMyCategory } from "@/lib/my-category.functions";

type SupabaseFake = { rpc: ReturnType<typeof vi.fn>; from: ReturnType<typeof vi.fn> };
const get = getMyCategory as unknown as (x: { context: { supabase: SupabaseFake } }) => Promise<any>;
const save = saveMyCategory as unknown as (x: {
  data: { category: "male" | "female" };
  context: { supabase: SupabaseFake; userId: string | null };
}) => Promise<any>;
function fake(responses: Array<{ data?: unknown; error?: unknown }>): SupabaseFake {
  const rpc = vi.fn();
  for (const response of responses) rpc.mockResolvedValueOnce({ data: response.data ?? null, error: response.error ?? null });
  const from = vi.fn(() => { throw new Error("Never use client UPDATE to set category"); });
  return { rpc, from };
}
const uid = "0034a758-4f07-4317-b8d8-0ea16cf77140";
const migration = readFileSync("supabase/migrations/20261120124000_spec036_r231_atomic_player_category.sql", "utf8");
const source = readFileSync("src/lib/my-category.functions.ts", "utf8");
const sheet = readFileSync("src/components/sessions/SetCategoryToJoinSheet.tsx", "utf8");
const locale = readFileSync("src/lib/i18n.tsx", "utf8");
const sessionRoute = readFileSync("src/routes/sessions.$sessionId.tsx", "utf8");

describe("Spec036 R231 — race-safe and fail-closed new-player category gate", () => {
  it("reads a truly empty new player's persisted category and allows only a verified choice", async () => {
    const db = fake([{ data: [{ gender: null }] }]);
    expect(await get({ context: { supabase: db } })).toEqual({ known: true, category: null });
    expect(db.rpc).toHaveBeenCalledWith("get_my_profile_sensitive_fields");
  });
  it("recognizes an existing category without offering a flip", async () => {
    const db = fake([{ data: [{ gender: "male" }] }]);
    expect(await get({ context: { supabase: db } })).toEqual({ known: true, category: "male" });
  });
  it("fails closed on protected RPC permission/network error", async () => {
    const db = fake([{ error: { code: "42501", message: "private lookup denied" } }]);
    expect(await get({ context: { supabase: db } })).toEqual({ known: false, category: null });
  });
  it("fails closed when a profile row is missing or response type is ambiguous", async () => {
    for (const data of [[], null, {}, [{ gender: "unknown" }], [{ gender: 5 }]]) {
      const db = fake([{ data }]);
      expect(await get({ context: { supabase: db } })).toEqual({ known: false, category: null });
    }
  });
  it("saves via the exact atomic self-scoped SQL RPC, never directly updates profiles", async () => {
    const db = fake([{ data: "saved" }]);
    expect(await save({ data: { category: "female" }, context: { supabase: db, userId: uid } }))
      .toEqual({ ok: true, category: "female" });
    expect(db.rpc).toHaveBeenCalledExactlyOnceWith("set_my_player_category_once", { p_category: "female" });
    expect(db.from).not.toHaveBeenCalled();
  });
  it("rejects concurrent second choice with existing category visible to its owner", async () => {
    const db = fake([{ data: "already_set" }, { data: [{ gender: "male" }] }]);
    const result = await save({ data: { category: "female" }, context: { supabase: db, userId: uid } });
    expect(result).toMatchObject({ ok: false, code: "already_set", category: "male" });
    expect(db.rpc).toHaveBeenNthCalledWith(2, "get_my_profile_sensitive_fields");
    expect(db.from).not.toHaveBeenCalled();
  });
  it("does not invent success on no profile, invalid result or RPC error", async () => {
    for (const response of [
      { data: "profile_missing" },
      { data: "invalid_category" },
      { data: "saved_as_somebody_else" },
      { error: { code: "42883", message: "RPC not yet deployed" } },
    ]) {
      const db = fake([response]);
      const result = await save({ data: { category: "male" }, context: { supabase: db, userId: uid } });
      expect(result).toMatchObject({ ok: false, code: "save_failed" });
      expect(db.from).not.toHaveBeenCalled();
    }
  });
  it("refuses a missing authenticated user before any RPC", async () => {
    const db = fake([]);
    const result = await save({ data: { category: "female" }, context: { supabase: db, userId: null } });
    expect(result).toMatchObject({ ok: false, code: "unauthorized" });
    expect(db.rpc).not.toHaveBeenCalled();
  });
  it("migration has no caller-supplied userId, atomic null-only update and denied anonymous rights", () => {
    expect(migration).toContain("CREATE OR REPLACE FUNCTION public.set_my_player_category_once(p_category text)");
    expect(migration).toMatch(/SECURITY DEFINER[\s\S]*SET search_path = pg_catalog, public/);
    expect(migration).toContain("v_user_id := auth.uid();");
    expect(migration).toMatch(/UPDATE public\.profiles[\s\S]*SET gender = p_category[\s\S]*WHERE id = v_user_id AND gender IS NULL;/);
    expect(migration).toContain("IF FOUND THEN");
    expect(migration).toContain("RETURN 'already_set';");
    expect(migration).toContain("REVOKE ALL ON FUNCTION public.set_my_player_category_once(text) FROM PUBLIC;");
    expect(migration).toContain("REVOKE ALL ON FUNCTION public.set_my_player_category_once(text) FROM anon;");
    expect(migration).toContain("GRANT EXECUTE ON FUNCTION public.set_my_player_category_once(text) TO authenticated;");
    expect(migration).not.toMatch(/p_user_id|p_target_user/);
    expect(source).toContain('supabase.rpc("set_my_player_category_once"');
    expect(source).not.toContain('.update({ gender: data.category })');
  });
  it("lookup failure shows a retry instead of selecting a category blindly", () => {
    expect(sheet).toContain('stage === "unavailable"');
    expect(sheet).toContain('setMessage(t("sessions.categorySheet.checkFailed"))');
    expect(sheet).toContain('setCheckAttempt((attempt) => attempt + 1)');
    expect(sheet).toContain('stage !== "pick"');
    expect(sheet).not.toContain('if (!cancelled) setStage("pick")');
    expect(sheet).toContain('onSavedJoin()');
  });
  it("both retry labels are translated for all seven supported locales", () => {
    expect((locale.match(/"sessions\.categorySheet\.checkFailed":/g) ?? []).length).toBe(7);
    expect((locale.match(/"sessions\.categorySheet\.retryCheck":/g) ?? []).length).toBe(7);
  });
  it("does not bypass real join, lineup, phone, paid/waitlist or approval gates", () => {
    expect(sessionRoute).toContain('if (refusalCode === "PHONE_REQUIRED")');
    expect(sessionRoute).toContain('if (refusalCode === "CATEGORY_RESTRICTED")');
    expect(sessionRoute).toContain('onSavedJoin={() => void resumeJoinAfterProfile()}');
    expect(sessionRoute).toContain('await doJoin({ deferProfileSheet: true, deferPaymentChoice: true });');
    expect(sessionRoute).toContain('await joinAndClaimLineupSpot({ data })');
    expect(sessionRoute).toContain('await claimLineupSpot({ data })');
    expect(sessionRoute).toContain('setPaymentChoiceOpen(true)');
  });
});
