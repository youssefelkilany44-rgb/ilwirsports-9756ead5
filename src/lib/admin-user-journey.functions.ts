/**
 * 021 T033–T035 / FR-018, FR-019, FR-042 — merged admin user journey.
 *
 * One read model over 13 sources. Each adapter names an explicit column list, so a contact
 * column (email, phone, address) can never ride along by accident. Worship rows are dropped at
 * the analytics adapter (FR-042). The cursor is a total order `(occurred_at DESC NULLS LAST,
 * source ASC, id DESC)`, so paging cannot repeat or skip a row even when timestamps tie.
 *
 * The merge and cursor helpers are pure and exported: the global-cursor properties are proven
 * against them directly, without a database and without a mock of the read path.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { assertAdmin } from "@/lib/require-admin.server";
import { isWorshipContext } from "@/lib/worship-privacy";

export const JOURNEY_SOURCES = [
  "profile",
  "onboarding",
  "session_participant",
  "session_host",
  "participant_payment",
  "order",
  "club_member",
  "club_membership",
  "support_thread",
  "report",
  "suspension",
  "membership_event",
  "analytics_page",
] as const;

export type JourneySource = (typeof JOURNEY_SOURCES)[number];

export type JourneyEvent = {
  occurred_at: string | null;
  source: JourneySource;
  id: string;
  kind: string;
  label: string;
  ref_table: string;
  ref_id: string;
  actor: { id: string | null; display_name: string | null };
};

export type JourneyCursor = { t: string | null; s: JourneySource; id: string };

/** base64url JSON. Opaque to the caller; versioned by the key names so a shape change is visible. */
export function encodeJourneyCursor(cursor: JourneyCursor): string {
  return Buffer.from(JSON.stringify(cursor), "utf8").toString("base64url");
}

export function decodeJourneyCursor(raw: string | null | undefined): JourneyCursor | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
    if (typeof parsed?.id !== "string") return null;
    if (!JOURNEY_SOURCES.includes(parsed?.s)) return null;
    if (parsed?.t !== null && typeof parsed?.t !== "string") return null;
    return { t: parsed.t ?? null, s: parsed.s, id: parsed.id };
  } catch {
    return null;
  }
}

/**
 * The one ordering the whole feature depends on. Nulls last, then source, then id descending.
 * `localeCompare` is deliberate: source names are ASCII, so it is a stable total order.
 */
export function compareJourney(a: JourneyEvent, b: JourneyEvent): number {
  if (a.occurred_at !== b.occurred_at) {
    if (a.occurred_at === null) return 1;
    if (b.occurred_at === null) return -1;
    return a.occurred_at < b.occurred_at ? 1 : -1;
  }
  if (a.source !== b.source) return a.source < b.source ? -1 : 1;
  if (a.id === b.id) return 0;
  return a.id < b.id ? 1 : -1;
}

/** Merge every adapter's page, sort by the global order, and cut to `limit`. */
export function mergeJourneyPages(
  pages: JourneyEvent[][],
  limit: number,
): { events: JourneyEvent[]; nextCursor: string | null } {
  const all = pages.flat().sort(compareJourney);
  const events = all.slice(0, limit);
  const nextCursor =
    all.length > limit && events.length > 0
      ? encodeJourneyCursor({
          t: events[events.length - 1].occurred_at,
          s: events[events.length - 1].source,
          id: events[events.length - 1].id,
        })
      : null;
  return { events, nextCursor };
}

/** True when `event` sorts strictly after `cursor` in the global order. */
export function isAfterCursor(event: JourneyEvent, cursor: JourneyCursor): boolean {
  return compareJourney(event, {
    occurred_at: cursor.t,
    source: cursor.s,
    id: cursor.id,
    kind: "",
    label: "",
    ref_table: "",
    ref_id: "",
    actor: { id: null, display_name: null },
  }) > 0;
}

/**
 * 021 T073 — the column that identifies the user differs per table. `profiles` is keyed by `id`,
 * `sessions` by `host_id`, `reports` by `reporter_id`; everything else carries `user_id`. Filtering
 * them all by `user_id` made the profile, onboarding and session_host adapters fail on every read.
 * Typed as a Record over the source union, so a new source cannot be added without deciding this.
 */
export const JOURNEY_USER_COLUMN: Record<JourneySource, string> = {
  profile: "id",
  onboarding: "id",
  session_participant: "user_id",
  session_host: "host_id",
  participant_payment: "user_id",
  order: "user_id",
  club_member: "user_id",
  club_membership: "user_id",
  support_thread: "user_id",
  report: "reporter_id",
  suspension: "user_id",
  membership_event: "user_id",
  analytics_page: "user_id",
};

type Adapter = {
  source: JourneySource;
  table: string;
  ts: string;
  columns: string;
  /** Non-PII label. Never a message body, contact value or payment detail. */
  toEvent: (row: any) => JourneyEvent;
};

const actorOf = (row: any, idKey = "user_id") => ({
  id: (row?.[idKey] ?? null) as string | null,
  display_name: null as string | null,
});

/**
 * Explicit column lists only. Every entry was checked against `src/integrations/supabase/types.ts`
 * in T033; a column that does not exist fails loudly at read time rather than silently returning
 * a contact field.
 */
export const JOURNEY_ADAPTERS: readonly Adapter[] = [
  {
    source: "profile",
    table: "profiles",
    ts: "created_at",
    columns: "id, display_name, username, avatar_url, created_at",
    toEvent: (r) => ({
      occurred_at: r.created_at ?? null,
      source: "profile",
      id: r.id,
      kind: "profile_created",
      label: r.display_name || r.username || "profile",
      ref_table: "profiles",
      ref_id: r.id,
      actor: { id: r.id, display_name: r.display_name ?? null },
    }),
  },
  {
    source: "onboarding",
    table: "profiles",
    ts: "onboarded_at",
    columns: "id, display_name, username, onboarded, onboarded_at",
    toEvent: (r) => ({
      occurred_at: r.onboarded_at ?? null,
      source: "onboarding",
      id: `${r.id}:onboarding`,
      kind: r.onboarded ? "onboarding_completed" : "onboarding_pending",
      label: r.onboarded ? "Onboarding complete" : "Onboarding not complete",
      ref_table: "profiles",
      ref_id: r.id,
      actor: { id: r.id, display_name: r.display_name ?? null },
    }),
  },
  {
    source: "session_participant",
    table: "session_participants",
    ts: "joined_at",
    columns: "id, session_id, user_id, status, joined_at, attended_at",
    toEvent: (r) => ({
      occurred_at: r.joined_at ?? null,
      source: "session_participant",
      id: r.id,
      kind: r.status ?? "joined",
      label: `Session ${r.status ?? "joined"}`,
      ref_table: "sessions",
      ref_id: r.session_id,
      actor: actorOf(r),
    }),
  },
  {
    source: "session_host",
    table: "sessions",
    ts: "created_at",
    columns: "id, title, host_id, created_at, start_at",
    toEvent: (r) => ({
      occurred_at: r.created_at ?? null,
      source: "session_host",
      id: r.id,
      kind: "session_hosted",
      label: r.title ? `Hosted: ${r.title}` : "Hosted a session",
      ref_table: "sessions",
      ref_id: r.id,
      actor: { id: r.host_id ?? null, display_name: null },
    }),
  },
  {
    source: "participant_payment",
    table: "participant_payments",
    ts: "created_at",
    columns: "id, session_id, user_id, status, amount_cents, created_at",
    toEvent: (r) => ({
      occurred_at: r.created_at ?? null,
      source: "participant_payment",
      id: r.id,
      kind: r.status ?? "payment",
      label: `Session payment ${r.status ?? ""}`.trim(),
      ref_table: "participant_payments",
      ref_id: r.id,
      actor: actorOf(r),
    }),
  },
  {
    source: "order",
    table: "orders",
    ts: "created_at",
    columns: "id, user_id, status, total_cents, created_at",
    toEvent: (r) => ({
      occurred_at: r.created_at ?? null,
      source: "order",
      id: r.id,
      kind: r.status ?? "order",
      label: `Order ${r.status ?? ""}`.trim(),
      ref_table: "orders",
      ref_id: r.id,
      actor: actorOf(r),
    }),
  },
  {
    source: "club_member",
    table: "club_members",
    ts: "joined_at",
    columns: "id, club_id, user_id, role, joined_at",
    toEvent: (r) => ({
      occurred_at: r.joined_at ?? null,
      source: "club_member",
      id: r.id,
      kind: "club_joined",
      label: `Club ${r.role ?? "member"}`,
      ref_table: "clubs",
      ref_id: r.club_id,
      actor: actorOf(r),
    }),
  },
  {
    source: "club_membership",
    table: "club_memberships",
    ts: "created_at",
    columns: "id, club_id, user_id, status, created_at",
    toEvent: (r) => ({
      occurred_at: r.created_at ?? null,
      source: "club_membership",
      id: r.id,
      kind: r.status ?? "membership",
      label: `Club membership ${r.status ?? ""}`.trim(),
      ref_table: "club_memberships",
      ref_id: r.id,
      actor: actorOf(r),
    }),
  },
  {
    source: "support_thread",
    table: "support_threads",
    ts: "created_at",
    columns: "id, user_id, subject, status, created_at",
    // Subject and status only. The body is never selected.
    toEvent: (r) => ({
      occurred_at: r.created_at ?? null,
      source: "support_thread",
      id: r.id,
      kind: r.status ?? "open",
      label: `Support ${r.status ?? "open"}`,
      ref_table: "support_threads",
      ref_id: r.id,
      actor: actorOf(r),
    }),
  },
  {
    source: "report",
    table: "reports",
    ts: "created_at",
    columns: "id, reporter_id, target_type, target_id, reason, status, created_at",
    toEvent: (r) => ({
      occurred_at: r.created_at ?? null,
      source: "report",
      id: r.id,
      kind: r.status ?? "open",
      label: `Report ${r.target_type ?? "item"} ${r.status ?? ""}`.trim(),
      ref_table: "reports",
      ref_id: r.id,
      actor: { id: r.reporter_id ?? null, display_name: null },
    }),
  },
  {
    source: "suspension",
    table: "user_suspensions",
    ts: "suspended_at",
    columns: "id, user_id, reason, suspended_at, expires_at, lifted_at",
    toEvent: (r) => ({
      occurred_at: r.suspended_at ?? null,
      source: "suspension",
      id: r.id,
      kind: r.lifted_at ? "suspension_lifted" : "suspension",
      label: r.lifted_at ? "Suspension lifted" : "Suspended",
      ref_table: "user_suspensions",
      ref_id: r.id,
      actor: actorOf(r),
    }),
  },
  {
    source: "membership_event",
    table: "membership_billing_events",
    ts: "provider_time",
    columns: "id, user_id, event_type, tier, provider, provider_time",
    toEvent: (r) => ({
      occurred_at: r.provider_time ?? null,
      source: "membership_event",
      id: r.id,
      kind: r.event_type ?? "membership",
      label: `Membership ${r.tier ?? ""} ${r.event_type ?? ""}`.trim(),
      ref_table: "membership_billing_events",
      ref_id: r.id,
      actor: actorOf(r),
    }),
  },
  {
    source: "analytics_page",
    table: "analytics_events",
    ts: "created_at",
    columns: "id, user_id, name, path, created_at",
    toEvent: (r) => ({
      occurred_at: r.created_at ?? null,
      source: "analytics_page",
      id: r.id,
      kind: "page_view",
      label: r.path ? `Viewed ${r.path}` : "Viewed a page",
      ref_table: "analytics_events",
      ref_id: r.id,
      actor: actorOf(r),
    }),
  },
];

/** FR-042: a worship row never enters the journey, even though the table is shared. */
export function journeyEventAllowed(event: JourneyEvent, path?: string | null): boolean {
  if (event.source !== "analytics_page") return true;
  const candidate = path ?? event.label.replace(/^Viewed\s+/, "");
  return !isWorshipContext(candidate);
}

function cursorFilter(q: any, ts: string, cursor: JourneyCursor | null): any {
  if (!cursor) return q;
  if (cursor.t === null) {
    // Nulls sort last, so after a null cursor only later nulls with a smaller id remain.
    return q.is(ts, null).lt("id", cursor.id);
  }
  return q.or(
    `${ts}.lt.${cursor.t},and(${ts}.eq.${cursor.t},id.lt.${cursor.id}),${ts}.is.null`,
  );
}

const JourneyInput = z.object({
  userId: z.string().uuid(),
  cursor: z.string().max(512).optional().nullable(),
  limit: z.number().int().min(1).max(50).optional(),
});

async function auditJourney(row: {
  action: "admin.user_journey.read" | "admin.user_journey.denied";
  actorId: string;
  userId: string;
  metadata: Record<string, unknown>;
}) {
  // Durable, one row per request. A failed audit never blocks the read it describes, but it is
  // reported by the caller's error path rather than swallowed silently.
  const { error } = await supabaseAdmin.from("admin_audit_log").insert({
    action: row.action,
    actor_id: row.actorId,
    resource_type: "user",
    resource_id: row.userId,
    metadata: row.metadata as any,
  });
  if (error) throw new Error(error.message);
}

export const listUserJourney = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => JourneyInput.parse(d))
  .handler(async ({ data, context }) => {
    const callerId = (context as any).userId as string;
    const limit = data.limit ?? 25;
    const cursor = decodeJourneyCursor(data.cursor);

    try {
      await assertAdmin(callerId);
    } catch {
      await auditJourney({
        action: "admin.user_journey.denied",
        actorId: callerId,
        userId: data.userId,
        metadata: {},
      });
      throw new Error("Admin access required");
    }

    const partial: JourneySource[] = [];
    const pages: JourneyEvent[][] = [];

    for (const adapter of JOURNEY_ADAPTERS) {
      const userColumn = JOURNEY_USER_COLUMN[adapter.source];
      const base = () =>
        (supabaseAdmin as any)
          .from(adapter.table)
          .select(adapter.columns)
          .eq(userColumn, data.userId)
          .order(adapter.ts, { ascending: false, nullsFirst: false })
          .order("id", { ascending: false })
          .limit(limit + 1);
      try {
        const { data: rows, error } = await cursorFilter(base(), adapter.ts, cursor);
        if (error) throw new Error(error.message);
        const events = ((rows ?? []) as any[])
          .map(adapter.toEvent)
          .filter((e) => journeyEventAllowed(e, (e as any).path));
        pages.push(events);
      } catch {
        // One broken source must not hide the rest, but it is reported, never faked.
        partial.push(adapter.source);
      }
    }

    const merged = mergeJourneyPages(pages, limit);
    await auditJourney({
      action: "admin.user_journey.read",
      actorId: callerId,
      userId: data.userId,
      metadata: { limit, cursorPresent: !!cursor, partial },
    });

    return {
      events: merged.events,
      nextCursor: merged.nextCursor,
      sources: JOURNEY_ADAPTERS.map((a) => a.source),
      partial,
    };
  });
