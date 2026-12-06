// Branded short links: clean marketing paths (ilwirsports.app/25-duas) that 302
// to their full target with the campaign UTM baked in server-side. Handled in
// the Worker before any SSR so the redirect is instant, and so the shared
// link stays short while analytics still see the campaign parameters.
//
// The redirect target's query holds only tracking params, so crawlers that
// follow it land on the same Worker-cached product HTML as the bare URL
// (see product-html-cache.server.ts) and get the page's og tags.

export const BRANDED_SHORTLINKS: Record<string, string> = {
  "/25-duas":
    "/product/25-quranic-duas-for-kids-easy-to-master" +
    "?utm_source=whatsapp&utm_medium=group&utm_campaign=duas_launch",
};

export function brandedShortlinkRedirect(request: Request): Response | null {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  let url: URL;
  try {
    url = new URL(request.url);
  } catch {
    return null;
  }
  const target = BRANDED_SHORTLINKS[url.pathname];
  if (!target) return null;
  return new Response(null, {
    status: 302,
    headers: {
      location: new URL(target, url.origin).toString(),
      // Short edge/browser cache so a pre-launch target change propagates fast.
      "cache-control": "public, max-age=300",
    },
  });
}
