/**
 * Open an external URL in a new top-level tab from any context — including
 * the Lovable preview iframe, where `window.open(url, '_blank')` is sometimes
 * coerced into same-frame navigation. When that happens with sites that send
 * `X-Frame-Options: DENY` (e.g. web.whatsapp.com), the browser shows
 * `ERR_BLOCKED_BY_RESPONSE`.
 *
 * Strategy (must run synchronously inside a user gesture):
 *   1. Create a real <a target="_blank" rel="noopener noreferrer"> and click it.
 *      Anchors escape sandboxed iframes more reliably than window.open.
 *   2. If that somehow no-ops, fall back to window.open.
 *   3. Last resort: try top-level navigation (cross-origin safe — wrapped in
 *      try/catch so we never throw).
 */
export function openExternal(url: string): void {
  if (typeof window === "undefined") return;
  try {
    const a = document.createElement("a");
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    a.remove();
    return;
  } catch {
    /* fall through */
  }
  try {
    const w = window.open(url, "_blank", "noopener,noreferrer");
    if (w) return;
  } catch {
    /* fall through */
  }
  try {
    (window.top ?? window).location.href = url;
  } catch {
    window.location.href = url;
  }
}

/**
 * Build a WhatsApp share URL that works on both mobile and desktop without
 * loading web.whatsapp.com directly (which blocks iframing). `api.whatsapp.com`
 * is the official cross-platform deep link and redirects intelligently.
 */
export function whatsappShareUrl(text: string): string {
  return `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
}
