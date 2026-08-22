import { createServerFn } from "@tanstack/react-start";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

export type SponsorDTO = {
  id: string;
  name: string;
  tagline: string | null;
  description: string | null;
  logo_url: string | null;
  website: string | null;
  tier: string | null;
  glow_color: string | null;
  sort_order: number;
};

/**
 * Active + homepage-visible sponsors, ordered for display in the SponsorDock.
 * Public marketing data — no auth required, served via the admin client so
 * the home page renders for guests and during SSR without a 401.
 *
 * Preview/SSR safety: the admin client is a lazy Proxy that THROWS on first
 * access when SUPABASE_SERVICE_ROLE_KEY is absent (preview containers omit it).
 * The SponsorDock is decorative, so we degrade to an empty list instead of
 * letting that throw crash the whole page render. Production (keys present)
 * behaves exactly as before.
 */
export const listVisibleSponsors = createServerFn({ method: "GET" }).handler(
  async (): Promise<SponsorDTO[]> => {
    // Short-circuit before touching the admin Proxy when the service role key
    // is missing — avoids the "Missing Supabase environment variable(s)" throw.
    if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
      return [];
    }
    try {
      const { data, error } = await supabaseAdmin
        .from("sponsors")
        .select("id,name,tagline,description,logo_url,website,tier,glow_color,sort_order")
        .eq("active", true)
        .eq("homepage_visible", true)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: false })
        .limit(24);
      if (error) {
        console.error("listVisibleSponsors:", error.message);
        return [];
      }
      return (data ?? []) as SponsorDTO[];
    } catch (err) {
      // Any unexpected runtime error (client init, network) degrades to empty
      // rather than throwing an unhandled exception through SSR/preview.
      console.error(
        "listVisibleSponsors: unexpected error",
        err instanceof Error ? err.message : String(err),
      );
      return [];
    }
  },
);
