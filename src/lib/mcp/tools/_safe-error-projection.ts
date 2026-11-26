/** Shared non-reflective error projection; never return raw messages or routes. */
const SENSITIVE_TOPIC = /\b(?:prayer|worship|mosque|quran|salah)\b/i;
const SAFE_ERROR_CODE_FAMILIES = new Set([
  "AUTH",
  "CHECKOUT",
  "CHANNEL",
  "ERR",
  "FETCH",
  "HTTP",
  "NETWORK",
  "ORDER",
  "PAYMENT",
  "PHOTON",
  "PRODUCT",
  "QUOTE",
  "REALTIME",
  "RPC",
  "ROUTER",
  "SESSION",
  "SITEMAP",
  "STORE",
  "SUPABASE",
  "VALIDATION",
]);
const SAFE_REPORT_SOURCES = new Set([
  "admin-rpc",
  "auth-boot",
  "auth-fallback",
  "backend-fetch-diagnostics",
  "brand-image",
  "firebase-sw",
  "media-upload",
  "mutation",
  "native-bridge-misuse",
  "query-cache",
  "react-query",
  "react-query-boundary",
  "realtimenotifications",
  "router.defaultErrorComponent",
  "sitemap-products",
]);
const SAFE_ROUTE_ROOTS = new Set([
  "about",
  "admin",
  "auth",
  "checkout",
  "club",
  "clubs",
  "competitions",
  "compete",
  "contact",
  "events",
  "faq",
  "invite",
  "leagues",
  "matches",
  "members",
  "memberships",
  "orders",
  "product",
  "products",
  "profile",
  "sessions",
  "sitemap-products.xml",
  "store",
  "teams",
  "tournaments",
  "users",
  "venues",
]);
const SAFE_DYNAMIC_ROUTE_DEPTHS = new Map<string, ReadonlySet<number>>([
  ["club", new Set([2])],
  ["clubs", new Set([2])],
  ["competitions", new Set([2])],
  ["leagues", new Set([2])],
  ["matches", new Set([2])],
  ["members", new Set([2])],
  ["orders", new Set([2])],
  ["product", new Set([2])],
  ["products", new Set([2])],
  ["profile", new Set([2, 3])],
  ["sessions", new Set([2])],
  ["teams", new Set([2])],
  ["tournaments", new Set([2])],
  ["users", new Set([2])],
  ["venues", new Set([2])],
]);
const SAFE_STATIC_ROUTES = new Set([
  "/",
  "/about",
  "/admin",
  "/admin/store/products",
  "/admin/users",
  "/checkout",
  "/checkout/guest",
  "/checkout/success",
  "/profile",
  "/sitemap-products.xml",
  "/store",
]);
export function safeText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  if (SENSITIVE_TOPIC.test(value)) return "Sensitive error details withheld.";

  const codes = value.match(/\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+){1,5}\b/g) ?? [];
  const safeCode = codes.find((code) => SAFE_ERROR_CODE_FAMILIES.has(code.split("_")[0]));
  if (safeCode) return `Error code family: ${safeCode.split("_")[0]}.`;
  if (/realtime subscription[^\n]*timed[_ -]?out/i.test(value)) return "Realtime subscription timed out.";
  if (/realtime subscription[^\n]*channel[_ -]?error/i.test(value)) return "Realtime channel error.";
  if (/\b(?:hitpay|payment provider|payment service)\b/i.test(value)) return "Payment service configuration error.";
  if (/\b(?:duplicate key|unique constraint|conflict)\b/i.test(value)) return "Data conflict.";
  if (/\b(?:sqlstate|postgres(?:ql)?|postgrest|supabase|database|relation|schema cache)\b/i.test(value)) {
    return "Database request failed.";
  }
  if (/\b(?:timed?[_ -]?out|timeout|statement timeout)\b/i.test(value)) return "Request timed out.";
  if (/\b(?:not found|missing|404)\b/i.test(value)) return "Requested resource not found.";
  if (/\b(?:invalid|validation|too small|too large|must be)\b/i.test(value)) return "Input validation failed.";
  if (/\b(?:unavailable|not configured)\b/i.test(value)) return "A required service is unavailable.";
  if (/\b(?:permission|forbidden|unauthorized|not permitted)\b/i.test(value)) return "Access check failed.";
  if (/\b(?:rpc)\b/i.test(value)) return "RPC request failed.";
  if (/\b(?:error|failed|failure|exception|uncaught)\b/i.test(value)) return "Operation failed.";
  return "Unclassified error details withheld.";
}

export function safeRoute(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) return "/[other]";
  const path = value.split(/[?#]/, 1)[0];
  if (SENSITIVE_TOPIC.test(path)) return "/[private]";
  const normalizedPath = path.toLowerCase().replace(/\\/g, "/").replace(/\/{2,}/g, "/").replace(/\/$/, "") || "/";
  if (SAFE_STATIC_ROUTES.has(normalizedPath)) return normalizedPath;

  const segments = normalizedPath.split("/").filter(Boolean);
  const root = segments[0];
  if (!root || !SAFE_ROUTE_ROOTS.has(root)) return "/[other]";
  const safeDepths = SAFE_DYNAMIC_ROUTE_DEPTHS.get(root);
  if (!safeDepths?.has(segments.length)) return `/${root}`;

  // Dynamic segments are never reflected. Only known path shapes retain a
  // fixed template; any other root or segment shape falls back safely.
  return `/${root}${"/:id".repeat(segments.length - 1)}`;
}

export function safeSource(value: unknown): string {
  return typeof value === "string" && SAFE_REPORT_SOURCES.has(value) ? value : "other";
}
