/**
 * Public host identity for the signed-out session preview.
 *
 * Returns only public columns of the host's profile for a public, non-cancelled
 * session. Used by PublicSessionPreview so a guest sees the host's avatar next
 * to "Hosted by …" (the SSR loader only carries the host's display name).
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export type PublicSessionHost = {
  displayName: string | null;
  avatarUrl: string | null;
};

export const getPublicSessionHost = createServerFn({ method: "GET" })
  .inputValidator((d: unknown) => z.object({ session_id: z.string().uuid() }).strict().parse(d))
  .handler(async ({ data }): Promise<PublicSessionHost | null> => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: session } = await supabaseAdmin
        .from("sessions")
        .select("host_id, visibility, status")
        .eq("id", data.session_id)
        .maybeSingle();
      if (!session || session.visibility !== "public" || session.status === "cancelled") {
        return null;
      }
      const { data: host } = await supabaseAdmin
        .from("profiles")
        .select("display_name, avatar_url")
        .eq("id", session.host_id)
        .maybeSingle();
      if (!host) return null;
      return {
        displayName: (host.display_name as string | null) ?? null,
        avatarUrl: (host.avatar_url as string | null) ?? null,
      };
    } catch {
      return null;
    }
  });
