export const ARTICLE_SLUG_MAX = 160;
export function safeArticleSlug(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= ARTICLE_SLUG_MAX
    && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
}
export function isPreviousArticleSlug(metadata: unknown, requested: string, current: string): boolean {
  if (!safeArticleSlug(requested) || !safeArticleSlug(current) || requested === current
    || !metadata || typeof metadata !== "object" || Array.isArray(metadata)) return false;
  const previous = (metadata as Record<string, unknown>).previous_slugs;
  return Array.isArray(previous) && previous.some(slug => safeArticleSlug(slug) && slug === requested);
}