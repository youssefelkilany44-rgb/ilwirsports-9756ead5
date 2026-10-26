import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  getSessionArticleSummary,
  type SessionArticleSummary,
} from "@/lib/session-article/lookup.server";

/** Spec 023 FR-024. Shown when the lookup cannot be read: the UI then hides the story link. */
const NO_STORY: SessionArticleSummary = { article_url: null, article_status: "none" };

const inputSchema = z.object({ session_id: z.string().uuid() });

/**
 * The session page's "Read the session story" link. Runs with the caller's own client, so RLS
 * decides what is visible (a private session's draft is never advertised). It never throws to the
 * UI: any failure reads as "no story yet".
 */
export const getSessionStoryLink = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => {
    const parsed = inputSchema.safeParse(d);
    return { session_id: parsed.success ? parsed.data.session_id : "" };
  })
  .handler(async ({ data, context }): Promise<SessionArticleSummary> => {
    try {
      const { supabase } = context as any;
      if (!supabase || !data.session_id) return NO_STORY;
      return await getSessionArticleSummary(supabase, data.session_id);
    } catch {
      return NO_STORY;
    }
  });
