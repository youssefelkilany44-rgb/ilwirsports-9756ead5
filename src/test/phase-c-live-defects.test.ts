import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { claimFcmToken, FCM_PERSIST_FAILED_MESSAGE } from "@/lib/fcm-claim";
import { classifyToolError } from "@/lib/mcp/_telemetry";

const root = join(__dirname, "..", "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");

function fakeSupabase(rpcError: any, upsertError: any = null) {
  const upsert = vi.fn().mockResolvedValue({ error: upsertError });
  return {
    rpc: vi.fn().mockResolvedValue({ error: rpcError }),
    from: vi.fn(() => ({ upsert })),
    upsert,
  };
}
const input = { userId: "u-b", token: "t".repeat(40), platform: "android-pwa", userAgent: "ua" };

describe("claimFcmToken — a token owned by another account on this device", () => {
  it("claims through the RPC and never touches the table directly", async () => {
    const sb = fakeSupabase(null);
    await expect(claimFcmToken(sb, input)).resolves.toEqual({ ok: true });
    expect(sb.rpc).toHaveBeenCalledWith("claim_fcm_token", {
      _token: input.token,
      _platform: "android-pwa",
      _user_agent: "ua",
    });
    expect(sb.from).not.toHaveBeenCalled();
  });

  it("falls back to the legacy upsert only while the RPC is not deployed", async () => {
    const sb = fakeSupabase({ code: "PGRST202", message: "Could not find the function public.claim_fcm_token" });
    await expect(claimFcmToken(sb, input)).resolves.toEqual({ ok: true });
    expect(sb.upsert).toHaveBeenCalledTimes(1);
  });

  it("never surfaces raw RLS text to the UI (the live defect)", async () => {
    const rls = { code: "42501", message: 'new row violates row-level security policy (USING expression) for table "fcm_tokens"' };
    const r = await claimFcmToken(fakeSupabase(rls), input);
    expect(r).toEqual({ ok: false, code: "42501", message: FCM_PERSIST_FAILED_MESSAGE });
    expect(JSON.stringify(r)).not.toMatch(/row-level security/);
  });

  it("negative control: a non-missing RPC error does NOT fall back to the upsert", async () => {
    const sb = fakeSupabase({ code: "22023", message: "INVALID_TOKEN" });
    const r = await claimFcmToken(sb, input);
    expect(r.ok).toBe(false);
    expect(sb.upsert).not.toHaveBeenCalled();
  });

  it("all three persist paths go through the claim helper", () => {
    for (const f of ["src/lib/fcm.ts", "src/lib/native-push.ts", "src/lib/fcm.functions.ts"]) {
      const src = read(f);
      expect(src, f).toContain("claimFcmToken");
      expect(src, f).not.toMatch(/from\("fcm_tokens"\)\.upsert/);
    }
  });

  it("migration transfers ownership and stays narrow", () => {
    const sql = read("supabase/migrations/20261019120000_claim_fcm_token.sql");
    expect(sql).toMatch(/SECURITY DEFINER/);
    expect(sql).toMatch(/ON CONFLICT \(token\) DO UPDATE/);
    expect(sql).toMatch(/SET user_id\s+= EXCLUDED\.user_id/);
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.claim_fcm_token\(text, text, text\) FROM PUBLIC, anon/);
    expect(sql).toMatch(/RAISE EXCEPTION 'UNAUTHORIZED'/);
    expect(sql).not.toMatch(/CREATE POLICY|DROP POLICY/);
  });

  it("topic re-subscribe uses DO NOTHING (table has no UPDATE policy)", () => {
    expect(read("src/lib/fcm.functions.ts")).toMatch(/onConflict: "token,topic",\s*ignoreDuplicates: true/);
  });
});

describe("classifyToolError — MCP errors stay actionable, never a dropped connector", () => {
  it("keeps a tool's own [code]", () => {
    expect(classifyToolError(new Error("[payment_rule] Paid sessions need a DuitNow QR")).code).toBe("payment_rule");
  });
  it("maps RLS / privilege refusals to not_permitted without leaking policy text", () => {
    const c = classifyToolError({ code: "42501", message: 'new row violates row-level security policy for table "x"' });
    expect(c.code).toBe("not_permitted");
    expect(c.message).not.toMatch(/row-level/);
  });
  it("maps unique violations and not-found", () => {
    expect(classifyToolError({ code: "23505", message: "duplicate key" }).code).toBe("conflict");
    expect(classifyToolError({ code: "PGRST116", message: "0 rows" }).code).toBe("not_found");
  });
  it("negative control: an unknown error is uncaught, with a hint", () => {
    const c = classifyToolError(new Error("boom"));
    expect(c.code).toBe("uncaught");
    expect(c.hint).toBeTruthy();
  });
});

describe("join refusals are resolvable where they happen", () => {
  it("session page opens the category sheet instead of a duplicated toast", () => {
    const src = read("src/routes/sessions.$sessionId.tsx");
    expect(src).toMatch(/refusalCode === "CATEGORY_RESTRICTED"[\s\S]{0,80}setShowCategorySheet\(true\)/);
    expect(src).toContain("<SetCategoryToJoinSheet");
    // The old toast rendered the same sentence as title AND description.
    expect(src).not.toMatch(/JOIN_REFUSAL_I18N_KEY\[refusalCode\]\), \{\s*description: r\.message/);
  });

  it("category write never filters on gender (authenticated has no SELECT on it)", () => {
    const src = read("src/lib/my-category.functions.ts");
    expect(src).not.toMatch(/\.is\("gender"/);
    expect(src).toContain("get_my_profile_sensitive_fields");
    expect(src).toMatch(/code: "already_set"/);
  });

  it("MCP join tool gives a real next step for phone/category refusals", () => {
    const src = read("src/lib/mcp/tools/join-session-with-confirmation.ts");
    expect(src).toContain('"phone_required"');
    expect(src).toContain('"category_restricted"');
  });

  it("every locale has every category-sheet key", () => {
    const src = read("src/lib/i18n.tsx");
    for (const k of ["eyebrow", "title", "body", "men", "women", "checking", "saveFailed", "mismatchTitle", "mismatchBody", "close", "privacy"]) {
      const n = src.split(`"sessions.categorySheet.${k}":`).length - 1;
      expect(n, k).toBe(7);
    }
  });
});
