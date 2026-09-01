/**
 * wizard/drafts.functions.ts — server-side wizard draft persistence (C6 row 2,
 * FR-112, research R5). NOT localStorage: FR-131 exists because a browser-side
 * draft dies with the browser.
 *
 * ⚠ M4 STATUS: migration 20260903020300_wizard_drafts.sql is authored but NOT
 * applied (APPLY-ORDER-VERIFIED.md step 5 lists wizard_drafts as "Verified
 * absent"; src/integrations/supabase/types.ts contains no wizard_drafts row).
 * These functions are written against the M4 schema per the implementation
 * directive; runtime calls fail with PGRST205 until the owner applies M4.
 * Wire-up into the wizards is BLOCKED on that apply.
 *
 * The generated Database type does not know the table yet, so the client is
 * cast to a minimal local shape — the SAME pattern the codebase already uses
 * for not-yet-generated objects (see `as any` supabase casts in clubs.new.tsx
 * and clubs.functions.ts:109). When M4 lands and types regenerate, this cast
 * is deleted and the real row types take over.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const WIZARD_KEYS = ["club_creation", "team_creation"] as const;

const DraftInput = z.object({
  wizard_key: z.enum(WIZARD_KEYS),
  step_index: z.number().int().min(0),
  data: z.record(z.unknown()),
});

/** The M4 `wizard_drafts` row shape, used until types.ts is regenerated. */
type WizardDraftRow = {
  user_id: string;
  wizard_key: string;
  step_index: number;
  data: Record<string, unknown>;
};

/** Minimal typed view of the client for the M4-only table. */
type DraftClient = {
  from(relation: "wizard_drafts"): {
    upsert(row: WizardDraftRow, opts: { onConflict: string }): Promise<{ error: { message: string } | null }>;
    select(cols: string): {
      eq(col: string, val: string): {
        eq(col2: string, val: string): {
          maybeSingle(): Promise<{ data: WizardDraftRow | null; error: { message: string } | null }>;
        };
      };
    };
    delete(): {
      eq(col: string, val: string): {
        eq(col2: string, val: string): Promise<{ error: { message: string } | null }>;
      };
    };
  };
};

/** Upsert the caller's single current draft for one wizard key. */
export const saveWizardDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => DraftInput.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { error } = await (supabase as unknown as DraftClient)
      .from("wizard_drafts")
      .upsert(
        {
          user_id: userId,
          wizard_key: data.wizard_key,
          step_index: data.step_index,
          data: data.data,
        },
        { onConflict: "user_id,wizard_key" },
      );
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

/** Read the caller's draft for one wizard key — null when none. */
export const loadWizardDraft = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ wizard_key: z.enum(WIZARD_KEYS) }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: row, error } = await (supabase as unknown as DraftClient)
      .from("wizard_drafts")
      .select("step_index, data")
      .eq("user_id", userId)
      .eq("wizard_key", data.wizard_key)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) return null;
    // `as any` because the serializer widens Record<string, unknown> to a
    // `{[x: string]: {}}` index type; the wire shape is the row as stored.
    return {
      step: row.step_index,
      data: row.data as any,
    };
  });

/** Delete the caller's draft — called only after a successful final submit
 * (M4 contract: a failed submission leaves the draft recoverable, FR-116). */
export const clearWizardDraft = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ wizard_key: z.enum(WIZARD_KEYS) }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { error } = await (supabase as unknown as DraftClient)
      .from("wizard_drafts")
      .delete()
      .eq("user_id", userId)
      .eq("wizard_key", data.wizard_key);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });
