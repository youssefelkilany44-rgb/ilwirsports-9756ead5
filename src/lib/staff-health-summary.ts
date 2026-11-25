/** Staff-facing observations, not provider uptime or unique incident counts. */
export const AUTH_METHODS = ["email", "google", "apple"] as const;
export type AuthMethod = (typeof AUTH_METHODS)[number];
export type AuthSetting = boolean | null;
export type AuthMethodHealth = {
  method: AuthMethod;
  status: "recent" | "issue" | "unknown";
  enabled: AuthSetting;
  recentIdentities: number | null;
  lastSignIn: string | null;
};
export type AuthMethodsPulse = {
  methods: AuthMethodHealth[];
  unattributedReports: number;
  reportingIncomplete: boolean;
};
export type HealthEvent = { name: string; props?: Record<string, unknown> | null };
export type IdentityObservation = {
  provider: unknown;
  recent_identities: unknown;
  last_sign_in_at: unknown;
};
const HARD_OAUTH_ERRORS = new Set([
  "timeout",
  "no_session",
  "session_failed",
  "exchange_failed",
  "callback_crashed",
  "redirect_uri_mismatch",
  "server_error",
  "temporarily_unavailable",
  "disallowed_useragent",
]);

export function authMethodSummary(
  settings: Record<AuthMethod, AuthSetting>,
  identities: IdentityObservation[] | null,
  events: HealthEvent[],
  incomplete: boolean,
  now: number,
): AuthMethodsPulse {
  // Legacy provider labels are browser metadata, not a verified attempt identity.
  const unattributedReports = events.filter(
    (event) =>
      event.name === "auth.oauth_error" &&
      typeof event.props?.code === "string" &&
      HARD_OAUTH_ERRORS.has(event.props.code),
  ).length;
  const methods: AuthMethodHealth[] = AUTH_METHODS.map((method) => {
    const matches = identities?.filter((row) => row.provider === method) ?? [];
    const row = matches.length === 1 ? matches[0] : null;
    const count =
      row &&
      typeof row.recent_identities === "number" &&
      Number.isSafeInteger(row.recent_identities) &&
      row.recent_identities >= 0
        ? row.recent_identities
        : null;
    const instant =
      typeof row?.last_sign_in_at === "string" ? Date.parse(row.last_sign_in_at) : NaN;
    const lastSignIn =
      Number.isFinite(instant) && instant <= now && instant >= now - 86_400_000
        ? new Date(instant).toISOString()
        : null;
    const enabled = settings[method];
    const status =
      enabled === false
        ? "issue"
        : enabled === true &&
            !incomplete &&
            unattributedReports === 0 &&
            count !== null &&
            count > 0 &&
            lastSignIn
          ? "recent"
          : "unknown";
    return { method, status, enabled, recentIdentities: count, lastSignIn };
  });
  return { methods, unattributedReports, reportingIncomplete: incomplete };
}

export const ERROR_CAUSES = [
  "auth",
  "network",
  "assets",
  "storage",
  "render",
  "rate_limit",
  "other",
] as const;
export type ErrorCause = (typeof ERROR_CAUSES)[number];
export type ErrorOccurrence = {
  user_id: string | null;
  occurred_at: string;
  source?: unknown;
  route?: unknown;
  message?: unknown;
};
export function errorCause(row: ErrorOccurrence): ErrorCause {
  const source = typeof row.source === "string" ? row.source.slice(0, 100) : "";
  const route = typeof row.route === "string" ? row.route.slice(0, 180) : "";
  const message = typeof row.message === "string" ? row.message.slice(0, 500) : "";
  if (
    /SecurityError|QuotaExceeded|storage.*(denied|unavailable)|localStorage|sessionStorage/i.test(
      message,
    )
  )
    return "storage";
  if (/chunk|dynamic import|module script|loading css/i.test(message)) return "assets";
  if (/rate.limit|too many requests|\b429\b/i.test(message)) return "rate_limit";
  if (/failed to fetch|network|load failed|timed? ?out|offline/i.test(message)) return "network";
  if (/hydration|render|TypeError|ReferenceError|cannot read properties/i.test(message))
    return "render";
  if (
    /^(oauth-callback|auth[-_])/.test(source) ||
    /^\/(login|signup|auth\/callback|reset-password)([/?#]|$)/.test(route)
  )
    return "auth";
  return "other";
}
export function errorOverview(rows: ErrorOccurrence[], d2: string, truncated: boolean) {
  const recent = new Set<string>(),
    all = new Set<string>();
  const counts = new Map<ErrorCause, number>();
  let total2d = 0,
    anonymous7d = 0,
    latest = -Infinity;
  for (const row of rows) {
    const inTwo = row.occurred_at >= d2;
    if (inTwo) total2d++;
    if (row.user_id) {
      all.add(row.user_id);
      if (inTwo) recent.add(row.user_id);
    } else anonymous7d++;
    const category = errorCause(row);
    counts.set(category, (counts.get(category) ?? 0) + 1);
    const instant = Date.parse(row.occurred_at);
    if (Number.isFinite(instant)) latest = Math.max(latest, instant);
  }
  const causes = [...counts]
    .map(([cause, count]) => ({ cause, count }))
    .sort((a, b) => b.count - a.count || a.cause.localeCompare(b.cause))
    .slice(0, 3);
  return {
    users2d: recent.size,
    users7d: all.size,
    truncated,
    total2d,
    total7d: rows.length,
    anonymous7d,
    causes,
    latestAt: Number.isFinite(latest) ? new Date(latest).toISOString() : null,
  };
}

export function perfOverview(events: HealthEvent[], truncated: boolean) {
  const samples = events
    .filter((e) => e.name === "perf.tab_switch_tti")
    .map((e) => e.props?.ms)
    .filter(
      (ms): ms is number =>
        typeof ms === "number" && Number.isFinite(ms) && ms >= 0 && ms <= 120_000,
    )
    .sort((a, b) => a - b);
  return {
    samples: samples.length,
    p95Ms: samples.length ? Math.round(samples[Math.ceil(samples.length * 0.95) - 1]) : null,
    truncated,
  };
}
