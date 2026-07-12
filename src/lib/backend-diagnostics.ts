export type BackendFailureKind =
  | "PERMISSION_DENIED"
  | "RLS_VIOLATION"
  | "UNAUTHENTICATED"
  | "HTTP_ERROR"
  | "NETWORK_ERROR";

export type BackendFailureDiagnostic = {
  kind: BackendFailureKind;
  status: number;
  method: string;
  url: string;
  table: string | null;
  rule: string | null;
  code: string | null;
  hint: string | null;
  rawMessage: string;
  userMessage: string;
};

function readBodyMessage(bodyText: string): {
  message: string;
  code: string | null;
  hint: string | null;
} {
  if (!bodyText) return { message: "", code: null, hint: null };
  try {
    const parsed = JSON.parse(bodyText) as {
      message?: unknown;
      details?: unknown;
      hint?: unknown;
      code?: unknown;
    };
    const message = [parsed.message, parsed.details]
      .filter((v): v is string => typeof v === "string" && v.length > 0)
      .join(" — ");
    return {
      message: message || bodyText.slice(0, 500),
      code: typeof parsed.code === "string" ? parsed.code : null,
      hint: typeof parsed.hint === "string" ? parsed.hint : null,
    };
  } catch {
    return { message: bodyText.slice(0, 500), code: null, hint: null };
  }
}

export function inferTableFromUrl(url: string): string | null {
  try {
    const u = new URL(url, typeof location !== "undefined" ? location.href : "https://app.local");
    const parts = u.pathname.split("/").filter(Boolean).map(decodeURIComponent);
    const rest = parts.indexOf("rest");
    if (rest >= 0 && parts[rest + 1] === "v1" && parts[rest + 2] && parts[rest + 2] !== "rpc") {
      return parts[rest + 2];
    }
    const rpc = parts.indexOf("rpc");
    if (rpc >= 0 && parts[rpc + 1]) return `rpc:${parts[rpc + 1]}`;
  } catch {
    // ignore malformed URLs
  }
  return null;
}

function inferTableFromMessage(message: string): string | null {
  const patterns = [
    /permission denied for (?:table|relation)\s+"?([a-zA-Z0-9_]+)"?/i,
    /row-level security policy for table\s+"?([a-zA-Z0-9_]+)"?/i,
    /violates row-level security policy for table\s+"?([a-zA-Z0-9_]+)"?/i,
    /relation\s+"public\.([a-zA-Z0-9_]+)"/i,
  ];
  for (const pattern of patterns) {
    const match = message.match(pattern);
    if (match?.[1]) return match[1];
  }
  return null;
}

function classifyFailure(
  status: number,
  message: string,
): { kind: BackendFailureKind; rule: string | null } {
  const lower = message.toLowerCase();
  if (status === 401 || lower.includes("jwt") || lower.includes("not authenticated")) {
    return { kind: "UNAUTHENTICATED", rule: "Authentication header/session" };
  }
  if (lower.includes("row-level security") || lower.includes("violates row-level")) {
    return { kind: "RLS_VIOLATION", rule: "RLS USING / WITH CHECK policy" };
  }
  if (status === 403 || lower.includes("permission denied")) {
    return { kind: "PERMISSION_DENIED", rule: "Data API grant or RLS policy" };
  }
  if (status === 0) return { kind: "NETWORK_ERROR", rule: null };
  return { kind: "HTTP_ERROR", rule: null };
}

export function parseBackendFailure(input: {
  status: number;
  method: string;
  url: string;
  bodyText?: string;
  fallbackMessage?: string;
}): BackendFailureDiagnostic {
  const body = readBodyMessage(input.bodyText ?? "");
  const rawMessage = body.message || input.fallbackMessage || `Request failed (${input.status})`;
  const { kind, rule } = classifyFailure(input.status, rawMessage);
  const table = inferTableFromMessage(rawMessage) ?? inferTableFromUrl(input.url);
  const prefix =
    kind === "HTTP_ERROR" ? `Request failed (${input.status})` : kind.replace(/_/g, " ");
  const target = table ? ` on ${table}` : "";
  return {
    kind,
    status: input.status,
    method: input.method,
    url: input.url,
    table,
    rule,
    code: body.code,
    hint: body.hint,
    rawMessage,
    userMessage: `${prefix}${target}`,
  };
}

export function isDatabaseAccessFailure(diagnostic: BackendFailureDiagnostic): boolean {
  return diagnostic.kind === "PERMISSION_DENIED" || diagnostic.kind === "RLS_VIOLATION";
}
