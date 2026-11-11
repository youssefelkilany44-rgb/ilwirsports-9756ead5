/**
 * Public, live PWA manifest. This is the manifest actually linked from HTML.
 * Served at the SAME /manifest.webmanifest path existing installations know.
 * Do not change this URL, the manifest ID, or the start_url on icon swaps.
 */
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/manifest.webmanifest")({
  server: {
    handlers: {
      GET: async () => {
        const { readPublishedBranding } = await import("@/lib/public-branding.server");
        const brand = await readPublishedBranding();
        const manifest = {
          name: "ILWIR SPORTS",
          short_name: "ILWIR",
          id: "/?source=pwa",
          description:
            "ILWIR SPORTS — find real sessions, scan in on match day, and build an earned player record. No Ego. Just ILWIR SPORTS.",
          start_url: "/?source=pwa",
          scope: "/",
          display: "standalone",
          display_override: ["standalone", "minimal-ui"],
          orientation: "portrait",
          background_color: "#0A0A0A",
          theme_color: "#0A0A0A",
          categories: ["sports", "lifestyle", "social"],
          handle_links: "preferred",
          launch_handler: { client_mode: ["navigate-existing", "auto"] },
          capture_links: "existing-client-navigate",
          icons: [
            { src: brand.favicon16, sizes: "16x16", type: "image/png", purpose: "any" },
            { src: brand.favicon32, sizes: "32x32", type: "image/png", purpose: "any" },
            { src: brand.favicon48, sizes: "48x48", type: "image/png", purpose: "any" },
            { src: brand.icon192, sizes: "192x192", type: "image/png", purpose: "any" },
            { src: brand.icon512, sizes: "512x512", type: "image/png", purpose: "any" },
            { src: brand.maskable512, sizes: "512x512", type: "image/png", purpose: "maskable" },
          ],
        };
        return Response.json(manifest, {
          headers: {
            "Content-Type": "application/manifest+json; charset=utf-8",
            "Cache-Control": "public, max-age=0, must-revalidate",
            ETag: `"ilwir-manifest-${brand.iconVersion}"`,
            "X-Content-Type-Options": "nosniff",
          },
        });
      },
    },
  },
});
