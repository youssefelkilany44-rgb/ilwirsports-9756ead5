/**
 * Public-only server function used by SSR root and /play metadata.
 * Do not add requireSupabaseAuth; crawlers and anonymous previews need it.
 */
import { createServerFn } from "@tanstack/react-start";
import type { PublishedBranding } from "@/lib/public-branding";

export const getPublishedBranding = createServerFn({ method: "GET" }).handler(
  async (): Promise<PublishedBranding> => {
    const mod = await import("@/lib/public-branding.server");
    return mod.readPublishedBranding();
  },
);

// Admin UI refresh path: POST bypasses reusable GET responses after a publication.
// It returns the same public, read-only projection; authentication and writes stay
// in their separately admin-guarded database RPCs.
export const refreshPublishedBranding = createServerFn({ method: "POST" }).handler(
  async (): Promise<PublishedBranding> => {
    const mod = await import("@/lib/public-branding.server");
    return mod.readPublishedBranding({ bypassCache: true });
  },
);
