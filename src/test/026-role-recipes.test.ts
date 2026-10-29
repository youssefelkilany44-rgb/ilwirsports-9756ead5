/**
 * 026 T047 — role-scoped task recipes (MSG-FR-12 / ORL K1).
 *
 * The registry exposed one flat list. There was no player/staff recipe
 * surface, so a player browsing what Ask ILWIR can do had no grouping by the
 * task they were actually doing.
 *
 * The grouping is **display only**. The test that matters is the last one: a
 * caller who knows a staff action id *without* seeing it — an old client, the
 * MCP schema, a screenshot — is refused by `execute`, not by the listing.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  ASK_ACTIONS,
  recipeActionIds,
  recipeGroups,
  runAskAction,
  type ActionContext,
} from "@/lib/ask-ilwir/registry.server";

vi.mock("@/lib/store/product-authority.server", () => ({
  createProductDraft: vi.fn(),
  updateProductDraft: vi.fn(),
  setVariants: vi.fn(),
  publishProduct: vi.fn(),
}));

import { publishProduct } from "@/lib/store/product-authority.server";

const { tables, chainOf } = vi.hoisted(() => {
  const tables: Record<string, { data?: unknown; error?: unknown }> = {};
  // A thenable builder: every filter method returns itself, and awaiting it
  // resolves the fixture. Typed without `any` so this file stays lint-clean.
  const chainOf = (result: { data?: unknown; error?: unknown }) => {
    const c: Record<string, unknown> = {};
    for (const m of ["select", "eq", "maybeSingle", "single", "limit", "order", "neq"]) {
      c[m] = m === "maybeSingle" || m === "single" ? () => Promise.resolve(result) : () => c;
    }
    c.then = (resolve: (v: unknown) => unknown) => Promise.resolve(result).then(resolve);
    return c;
  };
  return { tables, chainOf };
});

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: { from: (t: string) => chainOf(tables[t] ?? { data: null, error: null }) },
}));

function stubSupabase(roles: Record<string, boolean>) {
  return {
    from: (t: string) => chainOf(tables[t] ?? { data: null, error: null }),
    rpc: async (name: string, args: Record<string, unknown>) =>
      name === "has_role"
        ? { data: !!roles[args._role as string], error: null }
        : { data: null, error: { message: "unknown rpc" } },
  };
}

const ctxFor = (roles: Record<string, boolean>): ActionContext =>
  ({
    supabase: stubSupabase(roles) as never,
    userId: "uid-1",
    appOrigin: "https://ilwirsports.app",
  }) as ActionContext;

const STAFF = { admin: true, super_admin: false, store_manager: false };
const PLAYER = { admin: false, super_admin: false, store_manager: false };
const PRODUCT = { id: "11111111-2222-4333-8444-555555555555", title: "Tee" };
const STAFF_ONLY_IDS = ["store_draft_product", "store_update_price_stock", "store_publish_product"];

beforeEach(() => {
  vi.clearAllMocks();
  for (const k of Object.keys(tables)) delete tables[k];
  tables["products"] = { data: PRODUCT, error: null };
  tables["product_variants"] = {
    data: [{ id: "v1", size: "M", color: "black", stock: 5, price_cents: 1000 }],
    error: null,
  };
  vi.mocked(publishProduct).mockResolvedValue({ id: PRODUCT.id } as never);
});

describe("026 T047 — a player's recipes are own-account only", () => {
  it("never lists a staff mutation", () => {
    const ids = recipeActionIds(false);
    for (const id of STAFF_ONLY_IDS) expect(ids).not.toContain(id);
  });

  it("has no staff group at all", () => {
    expect(recipeGroups(false).map((g) => g.role)).not.toContain("staff");
    expect(recipeGroups(false).map((g) => g.id)).not.toContain("store_staff");
  });

  it("still covers every player action", () => {
    const ids = recipeActionIds(false);
    expect(ids).toContain("find_sessions");
    expect(ids).toContain("join_session");
    expect(ids).toContain("leave_session");
    expect(ids).toContain("my_profile_summary");
    expect(ids).toContain("update_profile_contact");
    expect(ids).toContain("start_walkthrough");
  });
});

describe("026 T047 — staff see the staff recipes, grouped", () => {
  it("adds the store group for staff only", () => {
    const groups = recipeGroups(true);
    const store = groups.find((g) => g.id === "store_staff");
    expect(store).toBeTruthy();
    expect(store!.role).toBe("staff");
    expect(store!.recipes.map((r) => r.id).sort()).toEqual([...STAFF_ONLY_IDS].sort());
  });

  it("NEGATIVE CONTROL: the two views genuinely differ", () => {
    // If the flag were ignored, this would be equal and every test above
    // would pass for the wrong reason.
    expect(recipeActionIds(true)).not.toEqual(recipeActionIds(false));
    expect(recipeActionIds(true).length).toBe(
      recipeActionIds(false).length + STAFF_ONLY_IDS.length,
    );
  });

  it("covers every registered action exactly once for staff", () => {
    const ids = recipeActionIds(true);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual(Object.keys(ASK_ACTIONS).sort());
  });

  it("keeps every staffOnly action out of the player groups", () => {
    for (const [id, action] of Object.entries(ASK_ACTIONS)) {
      if (!(action as { staffOnly?: boolean }).staffOnly) continue;
      const playerGroupIds = recipeGroups(false).flatMap((g) => g.recipes.map((r) => r.id));
      expect(playerGroupIds).not.toContain(id);
    }
  });
});

describe("026 T047 — a visible guide is never permission", () => {
  it("refuses a staff mutation for a player who knows the id out of band", async () => {
    // The id is not in this caller's recipe surface at all; they send it anyway.
    expect(recipeActionIds(false)).not.toContain("store_publish_product");

    const res = await runAskAction(
      "store_publish_product",
      { product_id: PRODUCT.id, confirm: true },
      ctxFor(PLAYER),
    );

    expect(res.ok).toBe(false);
    expect(res.code).toBe("forbidden");
    expect(vi.mocked(publishProduct)).not.toHaveBeenCalled();
  });

  it("NEGATIVE CONTROL: the same call as staff gets past the role guard", async () => {
    // Proves the refusal above came from the role check, not from a broken
    // fixture that fails for everyone.
    const res = await runAskAction(
      "store_publish_product",
      { product_id: PRODUCT.id, confirm: true },
      ctxFor(STAFF),
    );
    expect(res.code).not.toBe("forbidden");
  });
});
