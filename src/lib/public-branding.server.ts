/**
 * Read-only, public metadata projection. No admin credentials or private rows
 * are exposed to the browser, social crawlers, or the PWA manifest.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  FALLBACK_PUBLIC_BRANDING,
  resolvePublicBranding,
  type IconAssetRow,
  type SocialAssetRow,
  type PublishedBranding,
} from "@/lib/public-branding";

export async function readPublishedBranding(): Promise<PublishedBranding> {
  try {
    const [icons, social] = await Promise.all([
      supabaseAdmin
        .from("branding_assets")
        .select("version_hash,generated_paths")
        .eq("active", true)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      // The social table is an additive forward-only migration. Until the
      // migration is installed, existing public images keep working.
      supabaseAdmin
        .from("branding_social_assets" as never)
        .select("slot,storage_path,version_hash,mime_type,width,height")
        .eq("active", true)
        .limit(8),
    ]);
    if (icons.error || social.error) {
      // Never report "server record checked" when RLS/grants rejected its read.
      return FALLBACK_PUBLIC_BRANDING;
    }
    const getPublicUrl = (path: string) =>
      supabaseAdmin.storage.from("branding").getPublicUrl(path).data.publicUrl;
    return {
      ...resolvePublicBranding(
        icons.data as IconAssetRow | null,
        (social.data ?? []) as SocialAssetRow[],
        getPublicUrl,
      ),
      source: "database",
    };
  } catch {
    // A branding outage must not break navigation, sign-in or publishing.
    return FALLBACK_PUBLIC_BRANDING;
  }
}
