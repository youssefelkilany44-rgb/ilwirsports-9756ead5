/**
 * Phase C — inline "player category" step on the session page.
 *
 * join_session refuses with CATEGORY_RESTRICTED when a men/women session is
 * joined by a player whose `profiles.gender` is empty (or does not match).
 * Instead of a dead-end toast, the session page reads the player's category
 * and, when it has never been set, lets them set it once and join.
 *
 * Set-once in this flow: the sheet only writes when no category exists, so it
 * never offers a one-tap flip past a men/women gate (join_session stays the
 * authority either way). Writes go through the caller's user-scoped client —
 * the `profiles update self` policy is the authority.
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
  return { known: true, category: asCategory(row?.gender) };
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

    // `authenticated` has no SELECT grant on profiles.gender, so the guard
    // cannot live in a WHERE clause (42501) — read through the RPC first.
    const before = await readMyCategory(supabase);
    if (before.known && before.category) {
      return {
        ok: false,
        code: "already_set",
        category: before.category,
        message: "Your player category is already set on your profile.",
      };
    }

    const { error } = await supabase.from("profiles").update({ gender: data.category }).eq("id", userId);
    if (error) {
      console.error(
        JSON.stringify({ fn: "saveMyCategory", level: "error", userId, code: error.code, message: error.message }),
      );
      return { ok: false, code: "save_failed", message: "Couldn't save your category. Please try again." };
    }

    return { ok: true, category: data.category };
  });
