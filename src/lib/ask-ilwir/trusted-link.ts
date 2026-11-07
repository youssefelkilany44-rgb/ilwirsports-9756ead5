/** Only explicit ILWIR deep links become executable companion actions.
 * Never promote an arbitrary LLM/tool text URL to a clickable link.
 */
const ALLOWED_PATH =
  /^\/(?:deep\/walkthrough\/[a-z0-9_-]+|join\/[a-z0-9_-]+|sessions\/[a-f0-9-]{8,})\/?$/i;

export function trustedAskUrl(raw: string): string | null {
  if (!raw || raw.length > 1000) return null;
  try {
    const url = new URL(raw);
    if (
      url.protocol !== "https:" ||
      url.origin !== "https://ilwirsports.app" ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      !ALLOWED_PATH.test(url.pathname)
    ) return null;
    return url.href;
  } catch {
    return null;
  }
}
