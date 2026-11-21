type RouteKey = { file?: string; export?: string } | null;
type JsonDebugValue =
  | string
  | number
  | boolean
  | null
  | JsonDebugValue[]
  | { [key: string]: JsonDebugValue };

export type ServerFnQueryDebug = {
  table: string;
  operation: string;
  filters: string[];
  select?: string;
  note?: string;
};

export type ServerFnFailureRecord = {
  id: string;
  at: string;
  source: string;
  method: string;
  url: string;
  pathname: string;
  routeName: string | null;
  routeKey: RouteKey;
  payload: string | null;
  decodedPayload: JsonDebugValue | null;
  payloadPreview: string | null;
  decodedPayloadPreview: string | null;
  message: string;
  stack: string | null;
  tanstackVersions?: Record<string, string>;
  minorMismatch?: string[] | null;
  supabaseQuery: ServerFnQueryDebug | null;
};

let lastFailure: ServerFnFailureRecord | null = null;
const MAX_PAYLOAD_PREVIEW = 4_000;

function decodeSerovalPayload(payload: string | null): JsonDebugValue | null {
  if (!payload) return null;
  try {
    const root = JSON.parse(payload);
    if (root?.t?.p?.k?.includes?.("data")) {
      const dataIndex = root.t.p.k.indexOf("data");
      const encodedData = root.t.p.v?.[dataIndex];
      if (encodedData?.p?.k && Array.isArray(encodedData.p.k)) {
        const out: Record<string, JsonDebugValue> = {};
        encodedData.p.k.forEach((key: unknown, index: number) => {
          if (typeof key !== "string") return;
          const value = encodedData.p.v?.[index];
          out[key] =
            value && typeof value === "object" && "s" in value
              ? ((value as { s: JsonDebugValue }).s ?? null)
              : null;
        });
        return { data: out };
      }
    }
    return { raw: payload.slice(0, MAX_PAYLOAD_PREVIEW) };
  } catch {
    return null;
  }
}

export function decodeServerFnRouteKey(pathname: string): RouteKey {
  const m = pathname.match(/^\/_serverFn\/([A-Za-z0-9_-]+)/);
  if (!m) return null;
  try {
    const b64 = m[1].replace(/-/g, "+").replace(/_/g, "/");
    const pad = b64.length % 4 === 0 ? "" : "=".repeat(4 - (b64.length % 4));
    const decoded = (globalThis.atob ?? ((s: string) => Buffer.from(s, "base64").toString("utf8")))(
      b64 + pad,
    );
    const parsed = JSON.parse(typeof decoded === "string" ? decoded : String(decoded));
    return {
      file: typeof parsed?.file === "string" ? parsed.file : undefined,
      export: typeof parsed?.export === "string" ? parsed.export : undefined,
    };
  } catch {
    return null;
  }
}

export function getServerFnRouteName(routeKey: RouteKey): string | null {
  const exp = routeKey?.export;
  if (!exp) return null;
  return exp.replace(/_createServerFn_handler$/, "");
}

export function inferServerFnSupabaseQuery(routeKey: RouteKey): ServerFnQueryDebug | null {
  const routeName = getServerFnRouteName(routeKey);
  if (!routeName) return null;

  const profileQueries: Record<string, ServerFnQueryDebug> = {
    getXpFeedPage: {
      table: "xp_events",
      operation: "select",
      select: "id, amount, reason, ref_type, ref_id, metadata, created_at",
      filters: [
        "user_id = auth.uid()",
        "reason IN reasons (optional)",
        "created_at before/after cursor (optional)",
      ],
      note: "Profile XP activity feed pagination.",
    },
    getIdentity: {
      table: "profiles + profiles_private + user-scoped stats tables",
      operation: "select",
      filters: ["id/user_id = auth.uid()", "host_id = auth.uid()", "mvp_user_id = auth.uid()"],
      note: "Profile identity core loads user profile, clubs, XP, sessions, rankings, and deen stats.",
    },
    getAiIdentityPlan: {
      table: "weekly_plans",
      operation: "select/insert",
      filters: ["user_id = auth.uid()", "week_start = current ISO week"],
      note: "Profile weekly mission plan cache/generation.",
    },
    getPlanCompletions: {
      table: "plan_item_completions + weekly_milestone_unlocks",
      operation: "select",
      filters: ["user_id = auth.uid()", "week_start = current ISO week"],
      note: "Profile weekly mission completion state.",
    },
    completeMission: {
      table: "plan_item_completions + xp_events via award_xp RPC",
      operation: "insert/rpc",
      filters: ["user_id = auth.uid()", "week_start = current ISO week"],
      note: "Profile mission completion and XP award path.",
    },
    updateReminderSettings: {
      table: "profiles_private",
      operation: "upsert",
      filters: ["id = auth.uid()"],
      note: "Profile reminder settings save path.",
    },
  };

  return profileQueries[routeName] ?? null;
}

export function recordServerFnFailure(input: {
  source: string;
  request: Request;
  error: unknown;
  tanstackVersions?: Record<string, string>;
  minorMismatch?: string[] | null;
}): ServerFnFailureRecord {
  const url = new URL(input.request.url);
  const routeKey = decodeServerFnRouteKey(url.pathname);
  const payload = url.searchParams.get("payload");
  const decodedPayload = decodeSerovalPayload(payload);
  const message = input.error instanceof Error ? input.error.message : String(input.error);
  const stack = input.error instanceof Error ? (input.error.stack ?? null) : null;
  const record: ServerFnFailureRecord = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    at: new Date().toISOString(),
    source: input.source,
    method: input.request.method,
    url: input.request.url,
    pathname: url.pathname,
    routeName: getServerFnRouteName(routeKey),
    routeKey,
    payload,
    decodedPayload,
    payloadPreview: payload ? payload.slice(0, MAX_PAYLOAD_PREVIEW) : null,
    decodedPayloadPreview: decodedPayload
      ? JSON.stringify(decodedPayload, null, 2).slice(0, MAX_PAYLOAD_PREVIEW)
      : null,
    message,
    stack,
    tanstackVersions: input.tanstackVersions,
    minorMismatch: input.minorMismatch,
    supabaseQuery: inferServerFnSupabaseQuery(routeKey),
  };
  lastFailure = record;
  console.error("[server-fn-dispatcher-failure]", {
    id: record.id,
    source: record.source,
    method: record.method,
    pathname: record.pathname,
    routeName: record.routeName,
    routeKey: record.routeKey,
    // Payload contents are user-submitted (emails, phones…); log only size.
    payloadBytes: record.payload ? record.payload.length : 0,
    supabaseQuery: record.supabaseQuery,
    message: record.message,
    stack: record.stack,
    tanstackVersions: record.tanstackVersions,
    minorMismatch: record.minorMismatch,
  });
  // Monitoring/alerting hook: if SERVERFN_ALERT_WEBHOOK_URL is configured,
  // fire-and-forget a POST so on-call gets notified when /_serverFn 500s,
  // especially for /profile-related routes. Silently no-op when unset.
  try {
    const webhook = (globalThis as any)?.process?.env?.SERVERFN_ALERT_WEBHOOK_URL as
      | string
      | undefined;
    if (webhook) {
      const isProfile =
        (record.supabaseQuery?.note ?? "").toLowerCase().includes("profile") ||
        [
          "getXpFeedPage",
          "getWeeklyPlan",
          "getPlanCompletions",
          "completeMission",
          "updateReminderSettings",
        ].includes(record.routeName ?? "");
      void fetch(webhook, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          text: `🚨 /_serverFn 500 ${record.routeName ?? record.pathname} (${record.source})${isProfile ? " [PROFILE]" : ""}`,
          record: {
            id: record.id,
            at: record.at,
            source: record.source,
            routeName: record.routeName,
            pathname: record.pathname,
            message: record.message,
            supabaseQuery: record.supabaseQuery,
            isProfile,
          },
        }),
      }).catch(() => {});
    }
  } catch {
    /* alerting must never break the request path */
  }
  return record;
}

export function getLastServerFnFailure(): ServerFnFailureRecord | null {
  return lastFailure;
}
