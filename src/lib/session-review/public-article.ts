/**
 * Strictly resolve the canonical public story link returned by getRecapPublicData.
 * A session's private draft never has a link, and an arbitrary URL cannot
 * make the review route fetch unrelated content.
 */
export function publicSessionArticleSlug(url: string | null | undefined): string | null {
  if (!url) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" || parsed.hostname !== "ilwirsports.app"
    || parsed.port || parsed.search || parsed.hash) return null;
  const match = /^\/blog\/([a-z0-9]+(?:-[a-z0-9]+)*)\/?$/.exec(parsed.pathname);
  return match?.[1] ?? null;
}
