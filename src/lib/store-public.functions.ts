// Public read of the LIVE storefront's admin-authored content:
// homepage sections + collections. Mirrors the preview shape so the shared
// <Storefront> renders identically in live and preview. Published content only.
import { createServerFn } from "@tanstack/react-start";

export const getLiveStorefrontContent = createServerFn({ method: "GET" })
  .handler(async () => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

      // If a version is deployed, prefer its snapshot (frozen published content).
      const { data: dep } = await supabaseAdmin
        .from("store_deployment")
        .select("active_version_id")
        .maybeSingle();

      if (dep?.active_version_id) {
        const { data: ver } = await supabaseAdmin
          .from("store_versions")
          .select("snapshot")
          .eq("id", dep.active_version_id)
          .maybeSingle();
        const snap: any = ver?.snapshot ?? null;
        if (snap) {
          return {
            sections: (snap.sections ?? []).filter(
              (s: any) => (s.status ?? "published") === "published",
            ),
            collections: (snap.collections ?? []).filter(
              (c: any) => (c.status ?? "published") === "published",
            ),
          };
        }
      }

      // Fallback: live published rows.
      const [sections, collections] = await Promise.all([
        supabaseAdmin
          .from("store_homepage_sections")
          .select("*")
          .eq("status", "published")
          .order("sort", { ascending: true }),
        supabaseAdmin
          .from("store_collections")
          .select("*")
          .eq("status", "published")
          .order("sort", { ascending: true }),
      ]);

      return {
        sections: sections.data ?? [],
        collections: collections.data ?? [],
      };
    } catch (e: any) {
      console.error("getLiveStorefrontContent:", e?.message ?? e);
      // Fail silently — never blank the live store.
      return { sections: [], collections: [] };
    }
  });
