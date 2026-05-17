import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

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

/** Active + homepage-visible sponsors, ordered for display in the SponsorDock. */
export const listVisibleSponsors = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<SponsorDTO[]> => {
    const { supabase } = context as any;
    const { data, error } = await supabase
      .from("sponsors")
      .select("id,name,tagline,description,logo_url,website,tier,glow_color,sort_order")
      .eq("active", true)
      .eq("homepage_visible", true)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: false })
      .limit(24);
    if (error) throw new Error(error.message);
    return (data ?? []) as SponsorDTO[];
  });
