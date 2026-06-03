/**
 * Server-side logger for award_xp RPC failures.
 *
 * Always logs a structured line to stderr so failures show up in worker logs.
 * When SENTRY_DSN (and optional SENTRY_PROJECT_ID / SENTRY_INGEST_KEY) is set,
 * also POSTs a minimal Sentry "store" envelope so the failure surfaces as an
 * alertable event without pulling in the full @sentry/node bundle (which is
 * not Worker-safe).
 *
 * Best-effort: never throws. The RPC caller still returns its own typed error.
 */
export type XpFailureContext = {
  userId: string;
  amount: number;
  reason: string;
  refType?: string | null;
  metadata?: Record<string, unknown> | null;
  source: string; // e.g. "completeMission" | "togglePlanItem"
};

function safeStringify(v: unknown) {
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
}

export async function logXpAwardFailure(err: unknown, ctx: XpFailureContext) {
  const line = {
    kind: "award_xp_failure",
    at: new Date().toISOString(),
    source: ctx.source,
    userId: ctx.userId,
    amount: ctx.amount,
    reason: ctx.reason,
    refType: ctx.refType ?? null,
    metadata: ctx.metadata ?? null,
    error: (err as any)?.message ?? String(err),
    code: (err as any)?.code ?? null,
    hint: (err as any)?.hint ?? null,
  };
  // eslint-disable-next-line no-console
  console.error("[xp]", safeStringify(line));

  const dsn = process.env.SENTRY_DSN;
  if (!dsn) return;
  try {
    // Parse DSN: https://<key>@<host>/<project_id>
    const m = dsn.match(/^https:\/\/([^@]+)@([^/]+)\/(\d+)$/);
    if (!m) return;
    const [, key, host, projectId] = m;
    const url = `https://${host}/api/${projectId}/store/`;
    const payload = {
      event_id: crypto.randomUUID().replace(/-/g, ""),
      timestamp: line.at,
      level: "error",
      logger: "xp",
      platform: "javascript",
      message: `award_xp failed: ${line.error}`,
      tags: { source: ctx.source, reason: ctx.reason },
      extra: line,
    };
    await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Sentry-Auth": `Sentry sentry_version=7, sentry_key=${key}, sentry_client=ilwir-xp/1.0`,
      },
      body: JSON.stringify(payload),
      // Don't block the request loop on a slow Sentry endpoint.
      signal: AbortSignal.timeout(2000),
    }).catch(() => {});
  } catch {
    // swallow — logging must never break the caller
  }
}
