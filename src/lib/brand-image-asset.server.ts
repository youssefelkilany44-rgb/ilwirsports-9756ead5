/**
 * Server-only entry for MCP tools that need the brand/rehost pipeline without
 * going through a server function. Never import from client code.
 */
export async function brandImageAssetForStore(url: string) {
  const mod = await import("@/lib/brand-image.server");
  return mod.brandImageAssetForStore(url);
}
