/**
 * Phase D v4 A-02 — blank admin pages.
 *
 * Client-only routes (`ssr: false`: /admin/*, /connect, the OAuth consent page)
 * render a ~12 KB HTML shell whose only job is to ship the <script> that boots
 * the app. On production ~40% of those renders hit React's streaming bug #391
 * ("A previously unvisited boundary must have exactly one root segment") and
 * the stream is cut off after <head> — no <body>, no <script>, a black page
 * forever (measured live 2026-10-07: 2004-byte bodies, 0 scripts, 2/5 and
 * 3/5 requests; local wrangler log shows the React error).
 *
 * The shell is small, so for these paths only we buffer it, check it is a
 * complete document, and re-render (fresh request) when it is not. Every other
 * route keeps streaming untouched.
 */
export const CLIENT_ONLY_PREFIXES = ["/admin", "/connect", "/.lovable/oauth/consent"] as const;

export function isClientOnlyShellPath(pathname: string): boolean {
  return CLIENT_ONLY_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + "/"));
}

/** A shell is usable only if it closed the document AND shipped a script. */
export function isCompleteShell(html: string): boolean {
  return /<\/html>\s*$/i.test(html) && /<script\b[^>]*\bsrc=/i.test(html);
}

const RELOAD_FALLBACK = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/><meta name="robots" content="noindex,nofollow"/><title>Loading · ILWIR</title><style>html,body{margin:0;height:100%;background:#0b0d0f;color:#cfd6d2;font:14px system-ui,sans-serif;display:grid;place-items:center}</style></head><body><p>Loading…</p><script>setTimeout(function(){location.reload()},400)</script></body></html>`;

export async function guardClientOnlyShell(
  pathname: string,
  render: () => Promise<Response>,
  first: Response,
  maxAttempts = 3,
): Promise<Response> {
  if (!isClientOnlyShellPath(pathname)) return first;
  let res = first;
  for (let attempt = 1; ; attempt++) {
    const ct = res.headers.get("content-type") ?? "";
    if (res.status !== 200 || !ct.includes("text/html")) return res;
    const html = await res.text();
    if (isCompleteShell(html)) {
      const headers = new Headers(res.headers);
      headers.delete("content-length");
      return new Response(html, { status: res.status, statusText: res.statusText, headers });
    }
    console.error(JSON.stringify({ evt: "ssr.client_only_shell_truncated", pathname, attempt, bytes: html.length }));
    if (attempt >= maxAttempts) {
      const headers = new Headers(res.headers);
      headers.delete("content-length");
      headers.set("cache-control", "no-store");
      return new Response(RELOAD_FALLBACK, { status: 200, headers });
    }
    res = await render();
  }
}
