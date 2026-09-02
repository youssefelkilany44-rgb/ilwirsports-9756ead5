/**
 * Boundary-level SSR Error Sanitizer (S-C11).
 *
 * Prevents TanStack Start hydration payloads and server-rendered HTML from
 * leaking raw validation issue arrays (Zod), database internals, Postgres error
 * codes, and runtime stack traces to visitors, search crawlers, or devtools.
 */

const ZOD_PATTERNS = [
  /\[\s*\{\s*"code"\s*:/,
  /\{\s*"code"\s*:\s*"(?:invalid_type|too_small|too_big|custom|invalid_string|unrecognized_keys)"/,
  /"expected"\s*:\s*"/,
  /"received"\s*:\s*"/,
];

const DB_PATTERNS = [
  /\brelation\s+["'].*?["']\s+does\s+not\s+exist/i,
  /\bcolumn\s+["'].*?["']\s+does\s+not\s+exist/i,
  /\bsyntax\s+error\s+at\s+or\s+near\b/i,
  /\bpermission\s+denied\s+for\b/i,
  /\bviolates\s+(?:foreign\s+key|unique|check|not-null)\s+constraint\b/i,
  /\bPGRST\d{3}\b/,
  /\b(?:22P02|42P01|42703|23505|23503)\b/,
  /\bsupabaseAdmin\b/i,
  /\bservice_role\b/i,
];

const INTERNAL_PATTERNS = [
  /Cannot read properties of undefined \(reading 'method'\)/,
  /\bSERVER_FN_LOOKUP_FAILED\b/,
  /\n\s+at\s+[A-Za-z0-9_$.<>]+\s+\(/,
  /\bat\s+Object\.loader\b/,
  /\bat\s+handleServerAction\b/,
];

/**
 * Returns true if the message contains framework, schema, database, or runtime internals
 * that must not be serialized into client-accessible SSR HTML.
 */
export function isSensitiveErrorMessage(msg: string): boolean {
  if (!msg || typeof msg !== "string") return false;
  const trimmed = msg.trim();

  // Check Zod serialization
  if (ZOD_PATTERNS.some((p) => p.test(trimmed))) return true;

  // Check Database patterns
  if (DB_PATTERNS.some((p) => p.test(trimmed))) return true;

  // Check Internal runtime / stack traces
  if (INTERNAL_PATTERNS.some((p) => p.test(trimmed))) return true;

  return false;
}

/**
 * Returns a sanitized, safe public message when sensitive, or the original message if safe.
 */
export function sanitizeSerializedErrorMessage(raw: string): string {
  if (!isSensitiveErrorMessage(raw)) return raw;

  const trimmed = raw.trim();

  // If it's a Zod validation payload
  if (
    trimmed.startsWith("[") ||
    trimmed.startsWith("{") ||
    ZOD_PATTERNS.some((p) => p.test(trimmed))
  ) {
    return "Invalid request or parameters";
  }

  // Database or runtime crash
  return "An unexpected error occurred";
}

function unescapeJsString(str: string): string {
  try {
    return JSON.parse(`"${str.replace(/"/g, '\\"')}"`);
  } catch {
    return str
      .replace(/\\"/g, '"')
      .replace(/\\'/g, "'")
      .replace(/\\n/g, "\n")
      .replace(/\\r/g, "\r")
      .replace(/\\t/g, "\t")
      .replace(/\\\\/g, "\\");
  }
}

function escapeJsString(str: string, quoteChar: string): string {
  if (quoteChar === '"') {
    return str.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n");
  }
  return str.replace(/\\/g, "\\\\").replace(/'/g, "\\'").replace(/\n/g, "\\n");
}

function sanitizeScriptBody(body: string): string {
  const errorRegex = /(new\s+(?:[A-Za-z0-9_$]+\.)?(?:[A-Za-z0-9_$]+)?Error\s*\(\s*)(["'])((?:\\.|(?!\2)[^\\])*?)\2(\s*\))/g;

  return body.replace(errorRegex, (fullMatch, prefix, quote, innerContent, suffix) => {
    const unescaped = unescapeJsString(innerContent);
    if (!isSensitiveErrorMessage(unescaped)) {
      return fullMatch;
    }

    const safeMessage = sanitizeSerializedErrorMessage(unescaped);
    const escapedSafe = escapeJsString(safeMessage, quote);
    return `${prefix}${quote}${escapedSafe}${quote}${suffix}`;
  });
}

/**
 * Scans server-rendered HTML for serialized Error objects inside Seroval hydration scripts
 * ($R[id] = new Error("...") or new TypeError("...") etc.) and sanitizes any sensitive payloads.
 * S-C11d: Scoped strictly to <script> hydration blocks — never rewrites user content.
 */
export function sanitizeSsrHtml(html: string): string {
  if (!html || typeof html !== "string") return html;
  if (!html.includes("Error(")) return html;

  const scriptRegex = /(<script\b[^>]*>)([\s\S]*?)(<\/script>)/gi;

  return html.replace(scriptRegex, (fullTag, openTag, scriptBody, closeTag) => {
    // Only sanitize scripts containing Seroval hydration payloads ($R[ or $_TSR)
    if (!scriptBody.includes("Error(") || (!scriptBody.includes("$R[") && !scriptBody.includes("$_TSR"))) {
      return fullTag;
    }

    const sanitizedBody = sanitizeScriptBody(scriptBody);
    return `${openTag}${sanitizedBody}${closeTag}`;
  });
}

/**
 * Boundary-level middleware for SSR responses in server.ts.
 * Sanitizes HTML response bodies before they are delivered to the network.
 * S-C11a: Healthy responses (status < 500) stream with ZERO buffering.
 */
export async function sanitizeSsrHtmlResponse(response: Response): Promise<Response> {
  // S-C11a: Preserve streaming SSR app-wide. Never buffer healthy responses.
  if (response.status < 500) {
    return response;
  }

  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("text/html")) {
    return response;
  }

  const html = await response.text();
  const sanitized = sanitizeSsrHtml(html);

  if (sanitized === html) {
    return new Response(html, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  }

  const newHeaders = new Headers(response.headers);
  newHeaders.delete("content-length");

  return new Response(sanitized, {
    status: response.status,
    statusText: response.statusText,
    headers: newHeaders,
  });
}
