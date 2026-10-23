import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requestSessionReviewNudgesForHost } from "@/lib/session-reviews.nudges.server";

type Context = { supabase: any; userId: string };

const SessionInput = z.object({ session_id: z.string().uuid() });
export const requestSessionReviewNudges = createServerFn({ method: "POST" })
  .inputValidator((data) => SessionInput.parse(data))
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as Context;
    return requestSessionReviewNudgesForHost({
      sessionId: data.session_id,
      userId,
      supabase,
    });
  });
