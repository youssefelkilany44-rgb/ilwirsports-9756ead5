// Structured logger + lightweight metrics hook for createServerFn handlers.
// Emits a single JSON line per event so logs can be grepped + parsed downstream.
//
// Usage:
//   return withServerFnLogging("getPlanCompletions", { userId }, async () => { ... });

type Tags = Record<string, string | number | boolean | null | undefined>;

const ENV =
  (typeof process !== "undefined" && process.env?.NODE_ENV) ||
  (typeof import.meta !== "undefined" && (import.meta as any).env?.MODE) ||
  "unknown";

function emit(level: "info" | "warn" | "error", payload: Record<string, unknown>) {
  const line = JSON.stringify({
    at: new Date().toISOString(),
    env: ENV,
    ...payload,
  });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

// Pluggable metrics sink. Defaults to JSON log line; when
// SERVERFN_METRICS_WEBHOOK is set (server env), also forwards to that URL
// (fire-and-forget) so it can plug into Datadog/Logflare/Slack/etc.
const METRICS_WEBHOOK =
  typeof process !== "undefined" ? process.env?.SERVERFN_METRICS_WEBHOOK : undefined;

export const metricsSink: (metric: "serverfn.error" | "serverfn.ok", tags: Tags) => void = (
  metric,
  tags,
) => {
  emit("info", { metric, tags });
  if (METRICS_WEBHOOK) {
    try {
      void fetch(METRICS_WEBHOOK, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ metric, tags, at: new Date().toISOString() }),
        keepalive: true,
      }).catch(() => {});
    } catch {
      /* never let metrics break the request */
    }
  }
};

export async function withServerFnLogging<T>(
  handlerName: string,
  ctx: { userId?: string | null; payload?: unknown },
  fn: () => Promise<T>,
): Promise<T> {
  const correlationId =
    globalThis.crypto?.randomUUID?.() ??
    `cid-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const started = Date.now();
  emit("info", {
    evt: "serverfn.start",
    handler: handlerName,
    correlationId,
    userId: ctx.userId ?? null,
    payloadSummary: summarizePayload(ctx.payload),
  });
  try {
    const result = await fn();
    metricsSink("serverfn.ok", {
      handler: handlerName,
      userId: ctx.userId ?? null,
      env: ENV,
      durationMs: Date.now() - started,
    });
    return result;
  } catch (e) {
    const err = e as Error;
    emit("error", {
      evt: "serverfn.error",
      handler: handlerName,
      correlationId,
      userId: ctx.userId ?? null,
      durationMs: Date.now() - started,
      message: err?.message ?? String(e),
      name: err?.name ?? null,
      stack: err?.stack ?? null,
      payloadSummary: summarizePayload(ctx.payload),
    });
    metricsSink("serverfn.error", {
      handler: handlerName,
      userId: ctx.userId ?? null,
      env: ENV,
      errorName: err?.name ?? "Error",
    });
    throw e;
  }
}

function summarizePayload(p: unknown): unknown {
  if (p == null) return null;
  try {
    const s = JSON.stringify(p);
    return s.length > 500 ? s.slice(0, 500) + "…" : JSON.parse(s);
  } catch {
    return "[unserializable]";
  }
}
