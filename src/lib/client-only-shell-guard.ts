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

// Self-reloading page, capped at 3 reloads per tab (sessionStorage) so a
// persistent failure shows a manual "Try again" instead of a reload loop.
export const RELOAD_FALLBACK = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width, initial-scale=1"/><meta name="robots" content="noindex,nofollow"/><title>Loading · ILWIR</title><style>html,body{margin:0;height:100%;background:#0b0d0f;color:#cfd6d2;font:14px system-ui,sans-serif;display:grid;place-items:center}button{margin-top:12px;padding:8px 16px;border-radius:8px;border:1px solid #3a4440;background:#151a18;color:#e8eeea;font:inherit}</style></head><body><div style="text-align:center"><p id="m">Loading…</p><button id="b" hidden onclick="sessionStorage.removeItem('ilwir_shell_reload');location.reload()">Try again</button></div><script>(function(){var k='ilwir_shell_reload',n=0;try{n=+(sessionStorage.getItem(k)||0)}catch(e){}if(n<3){try{sessionStorage.setItem(k,String(n+1))}catch(e){}setTimeout(function(){location.reload()},400+n*600)}else{document.getElementById('m').textContent="This page didn't load.";document.getElementById('b').hidden=false}})()</script></body></html>`;

function fallbackResponse(base?: Response): Response {
  const headers = new Headers(base?.headers);
  headers.delete("content-length");
  headers.set("content-type", "text/html; charset=utf-8");
  headers.set("cache-control", "no-store");
  return new Response(RELOAD_FALLBACK, { status: 200, headers });
}

/**
 * Client-only shells must never surface as a 500 or a black page. A stream
 * that errors mid-body makes `res.text()` THROW (that is how the truncated
 * shell showed up after 3a17ffe1c: the throw reached the server wrapper and
 * became the branded 500 — ~1 in 6 live /admin loads on 2026-10-08). So every
 * failure mode — read throw, render throw, 5xx, truncated body — counts as a
 * failed attempt; after maxAttempts the reload page is served. Non-HTML and
 * non-5xx responses (redirects, 404s) pass through untouched.
 */
export async function guardClientOnlyShell(
  pathname: string,
  render: () => Promise<Response>,
  first: Response,
  maxAttempts = 3,
): Promise<Response> {
  if (!isClientOnlyShellPath(pathname)) return first;
  let res: Response | null = first;
  for (let attempt = 1; ; attempt++) {
    let reason = "";
    if (res) {
      const ct = res.headers.get("content-type") ?? "";
      if (res.status >= 500) {
        reason = `status_${res.status}`;
      } else if (res.status !== 200 || !ct.includes("text/html")) {
        return res;
      } else {
        let html: string | null = null;
        try {
          html = await res.text();
        } catch (e) {
          reason = `read_threw:${String((e as Error)?.message ?? e).slice(0, 120)}`;
        }
        if (html !== null) {
          if (isCompleteShell(html)) {
            const headers = new Headers(res.headers);
            headers.delete("content-length");
            return new Response(html, { status: res.status, statusText: res.statusText, headers });
          }
          reason = `truncated_${html.length}B`;
        }
      }
    }
    console.error(JSON.stringify({ evt: "ssr.client_only_shell_retry", pathname, attempt, reason }));
    if (attempt >= maxAttempts) return fallbackResponse(res ?? undefined);
    try {
      res = await render();
    } catch (e) {
      res = null;
      console.error(JSON.stringify({ evt: "ssr.client_only_shell_render_threw", pathname, attempt, error: String((e as Error)?.message ?? e).slice(0, 160) }));
    }
  }
}
