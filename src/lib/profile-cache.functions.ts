/**
 * Client-callable bridge to the server-side profile cache.
 *
 * Whenever a user updates their profile (display name, avatar, username),
 * call `notifyProfileUpdated` so the in-memory profile cache used by
 * payments and participant lists drops the stale entry and re-fetches the
 * fresh row on the next request.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  invalidateProfileCache,
  invalidateAllProfiles,
} from "@/lib/profile-cache.server";

/** Drop the current user's profile from the server-side cache. */
export const notifyProfileUpdated = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d?: { user_ids?: string[] }) =>
    z
      .object({ user_ids: z.array(z.string().uuid()).max(50).optional() })
      .parse(d ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context as any;
    const ids =
      data.user_ids && data.user_ids.length ? data.user_ids : [userId];
    const removed = invalidateProfileCache(ids);
    return { removed };
  });

/** Admin-only: flush the entire profile cache. */
export const flushProfileCache = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context as any;
    const { data: isAdmin } = await supabase.rpc("has_role", {
      _user_id: userId,
      _role: "admin",
    });
    if (!isAdmin) throw new Error("Admin only");
    const removed = invalidateAllProfiles();
    return { removed };
  });
