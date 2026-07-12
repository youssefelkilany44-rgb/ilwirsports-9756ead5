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
 */
export const listVisibleSponsors = createServerFn({ method: "GET" }).handler(
  async (): Promise<SponsorDTO[]> => {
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
  },
);
