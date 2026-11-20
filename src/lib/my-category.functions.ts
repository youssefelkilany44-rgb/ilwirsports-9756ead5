/**
 * Phase C — inline "player category" step on the session page.
 *
 * join_session refuses with CATEGORY_RESTRICTED when a men/women session is
 * joined by a player whose `profiles.gender` is empty (or does not match).
 * Instead of a dead-end toast, the session page reads the player's category
 * and, when it has never been set, lets them set it once and join.
 *
 * Set-once in this flow: a caller-bound SECURITY DEFINER RPC performs the
 * atomic UPDATE only when the existing category is NULL, so two overlapping
 * first-time saves cannot overwrite one another. The RPC accepts no user ID;
 * auth.uid() scopes the row. join_session remains the admission authority.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type PlayerCategory = "male" | "female";

export type MyCategoryStatus =
  | { known: true; category: PlayerCategory | null }
  | { known: false; category: null };

export type SaveMyCategoryResult =
  | { ok: true; category: PlayerCategory }
  | { ok: false; code: "already_set"; category: PlayerCategory | null; message: string }
  | { ok: false; code: "save_failed" | "unauthorized"; message: string };

function asCategory(value: unknown): PlayerCategory | null {
  return value === "male" || value === "female" ? value : null;
}

async function readMyCategory(supabase: any): Promise<MyCategoryStatus> {
  // gender is read through the sensitive-fields RPC (same path onboarding uses).
  const { data, error } = await supabase.rpc("get_my_profile_sensitive_fields");
  if (error) return { known: false, category: null };
  const row = Array.isArray(data) ? data[0] : data;
  // Missing profile or an unrecognized persisted value is NOT an unset
  // category. Never allow a blind overwrite when this protected read failed.
  if (!row || typeof row !== "object" || !Object.prototype.hasOwnProperty.call(row, "gender")) {
    return { known: false, category: null };
  }
  if (row.gender != null && !asCategory(row.gender)) {
    return { known: false, category: null };
  }
  return { known: true, category: asCategory(row.gender) };
}

export const getMyCategory = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<MyCategoryStatus> => {
    const { supabase } = context as any;
    return readMyCategory(supabase);
  });

export const saveMyCategory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { category: PlayerCategory }) =>
    z.object({ category: z.enum(["male", "female"]) }).parse(d),
  )
  .handler(async ({ data, context }): Promise<SaveMyCategoryResult> => {
    const { supabase, userId } = context as any;
    if (!userId) return { ok: false, code: "unauthorized", message: "Please sign in again." };

    // The signed-in role has no SELECT grant on profiles.gender, so a
    // client-side UPDATE ... WHERE gender IS NULL fails 42501. Instead call
    // the reviewed SQL function: atomic, caller-owned and no arbitrary user
    // ID; missing migration, RPC outage or ambiguous response must fail closed.
    const { data: status, error } = await supabase.rpc("set_my_player_category_once", {
      p_category: data.category,
    });
    if (error) {
      console.error(JSON.stringify({
        fn: "saveMyCategory", level: "error", code: error.code ?? "rpc_failed",
      }));
      return { ok: false, code: "save_failed", message: "Couldn't save your category. Please try again." };
    }
    if (status === "saved") return { ok: true, category: data.category };
    if (status === "already_set") {
      const before = await readMyCategory(supabase);
      return {
        ok: false, code: "already_set",
        category: before.known ? before.category : null,
        message: "Your player category is already set on your profile.",
      };
    }
    if (status === "unauthorized") {
      return { ok: false, code: "unauthorized", message: "Please sign in again." };
    }
    // invalid_category, profile_missing, unexpected enum or empty responses:
    // never assert that a profile was updated or automatically resume joining.
    return { ok: false, code: "save_failed", message: "Couldn't save your category. Please try again." };
  });
