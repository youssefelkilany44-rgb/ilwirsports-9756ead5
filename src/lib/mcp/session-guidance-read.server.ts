import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { isOccupiedSeatStatus } from "@/lib/attendance.functions";
import { attendanceProvenance } from "@/lib/sessions/attendance-verification";
import { isValidCoord } from "@/lib/qibla";
import { PG_TIMESTAMP, validTimestamp } from "./tools/_audit-page-cursor";
import { prayerContextFor } from "./tools/_prayer-context";
import { errorResult } from "./tools/_admin";

const uuid = z.string().uuid();
const ts = z.string().max(64).regex(PG_TIMESTAMP).refine(validTimestamp);
const short = z.string().max(1000);
const title = z.string().min(1).max(1000);
const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const membership = z.enum(["joined", "waitlist", "left", "kicked", "attended"]);
const lifecycle = z.enum(["scheduled", "live", "completed", "cancelled"]);
const base = z
  .object({
    id: uuid,
    title,
    start_at: ts,
    end_at: ts.nullable(),
    venue_name: short.nullable(),
    venue_address: z.string().max(2000).nullable(),
    status: lifecycle,
  })
  .strict();
const guidanceRow = base
  .extend({
    city: short.nullable(),
    fee_cents: count,
    currency: z.string().min(1).max(12),
    lat: z.number().finite().min(-90).max(90).nullable(),
    lng: z.number().finite().min(-180).max(180).nullable(),
  })
  .strict();
const detailRow = base
  .extend({
    sport_id: uuid.nullable(),
    host_id: uuid,
    capacity: count,
    description: z.string().max(20000).nullable(),
    visibility: z.enum(["public", "private", "club", "unlisted"]),
  })
  .strict();
const briefRow = guidanceRow
  .merge(detailRow)
  .extend({
    min_skill: z.enum(["beginner", "intermediate", "advanced", "pro"]).nullable(),
    access: z.string().min(1).max(100),
    sports: z.object({ name: short }).strict().nullable(),
    joins_locked: z.boolean(),
  })
  .strict();
const briefSession = briefRow.omit({ joins_locked: true }).strict();
const rosterRow = z.object({ session_id: uuid, user_id: uuid, status: membership }).strict();
const myRow = rosterRow.extend({ attended_at: ts.nullable() }).strict();
const compass = z.enum(["N", "NE", "E", "SE", "S", "SW", "W", "NW"]);
const bearing = z.number().finite().min(0).max(360);
const osmLink = z
  .string()
  .max(2048)
  .url()
  .refine((v) => {
    const u = new URL(v);
    return (
      u.origin === "https://www.openstreetmap.org" &&
      !u.username &&
      !u.password &&
      /^\/(?:node|way|relation)\/[0-9]+$/.test(u.pathname) &&
      !u.search &&
      !u.hash
    );
  });
const mosqueSummary = z.object({ name: title, distance_m: count, osm_url: osmLink }).strict();
const mosqueExtra = {
  cache_source: z.enum(["memory", "db", "overpass"]).optional(),
  overpass_latency_ms: z.number().finite().nonnegative().nullable().optional(),
};
const mosqueHit = mosqueSummary
  .extend({
    found: z.literal(true),
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    address: z.string().max(2000).nullable(),
    stale_since: ts.optional(),
    ...mosqueExtra,
  })
  .strict();
const mosqueMiss = z
  .object({
    found: z.literal(false),
    reason: z.enum(["no_results", "unavailable"]),
    ...mosqueExtra,
  })
  .strict();
const prayerSchema = z
  .object({
    qibla: z.object({ bearing_deg: bearing, compass }).strict().nullable(),
    mosque: z.discriminatedUnion("found", [mosqueHit, mosqueMiss]).nullable(),
    confidence: z.enum(["high", "low", "unknown"]),
    note: z.string().min(1).max(4000),
    deen_link: z.literal("/deen"),
  })
  .strict();
const qrSchema = z
  .object({
    checked_in: z.boolean(),
    status: z.enum(["checked_in", "pending", "not_joined", "cancelled", "ended"]),
    message: z.string().min(1).max(1000),
    checked_in_at: ts.optional(),
    membership_status: membership.nullable(),
    attendance_provenance: z.enum(["verified", "host_attested", "not_attended"]),
  })
  .strict();
const stepValue = z.string().max(6000);
const step = z.discriminatedUnion("step", [
  z.object({ step: z.literal("Arrive by"), value: ts, note: short }).strict(),
  z
    .object({
      step: z.literal("Venue"),
      value: stepValue,
      directions_url: z.string().max(2048).url().nullable(),
    })
    .strict(),
  z.object({ step: z.literal("Fee"), value: stepValue }).strict(),
  z
    .object({ step: z.literal("QR check-in"), value: stepValue, next_step: short.optional() })
    .strict(),
  z
    .object({
      step: z.literal("Prayer"),
      value: stepValue,
      qibla_deg: bearing.nullable(),
      qibla_compass: compass.nullable(),
      nearest_mosque: mosqueSummary.nullable(),
    })
    .strict(),
  z.object({ step: z.literal("Kit"), value: stepValue }).strict(),
]);
export const matchDaySchema = z
  .object({
    session_id: uuid,
    checklist: z.array(step).length(6),
    where_to_go_next: z.string().min(1).max(6000),
    player_pledge: short,
  })
  .strict();
export const sessionBriefSchema = z
  .object({
    session: briefSession,
    spots_left: count,
    joined: z.boolean(),
    fee_text: short,
    qr_check_in: qrSchema,
    prayer: prayerSchema,
    brief: z
      .object({
        what: z.string().max(2100),
        when: ts,
        where: z.string().max(2100),
        fee: short,
        spots: short,
        access: short,
        prayer: z.string().max(4000),
      })
      .strict(),
    where_to_go_next: z.string().min(1).max(6000),
    next_action: z.string().min(1).max(6000),
  })
  .strict();
export const mySessionDetailSchema = z
  .object({
    session: detailRow,
    participants: z.array(rosterRow.omit({ session_id: true }).strict()).max(1000),
  })
  .strict();
const parentColumns = "id,title,start_at,end_at,venue_name,venue_address,status";
const guidanceColumns = parentColumns + ",city,fee_cents,currency,lat,lng";
const detailColumns = parentColumns + ",sport_id,host_id,capacity,description,visibility";
const briefColumns =
  guidanceColumns +
  ",sport_id,host_id,capacity,description,visibility,min_skill,access,sports(name),joins_locked";
type Client = Pick<SupabaseClient, "from" | "rpc">;
type Parent = z.infer<typeof base>;
type Participant = z.infer<typeof myRow>;
type FailureCode = "session_read_failed" | "read_failed" | "read_incomplete" | "not_found";
class ReadFailure extends Error {
  constructor(readonly code: FailureCode) {
    super(code);
  }
}
const record = (v: unknown): v is Record<string, unknown> =>
  v !== null && typeof v === "object" && !Array.isArray(v);
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
async function receipt(query: PromiseLike<unknown>, failed: FailureCode) {
  let r: unknown;
  try {
    r = await query;
  } catch {
    throw new ReadFailure(failed);
  }
  if (!record(r) || !Object.hasOwn(r, "data") || !Object.hasOwn(r, "error"))
    throw new ReadFailure("read_incomplete");
  if (r.error !== null) throw new ReadFailure(record(r.error) ? failed : "read_incomplete");
  return r;
}
function parsed<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new ReadFailure("read_incomplete");
  return result.data;
}
function output<T>(schema: z.ZodType<T>, value: unknown): T {
  const data = parsed(schema, value);
  if (new TextEncoder().encode(JSON.stringify(data)).byteLength > 256 * 1024)
    throw new ReadFailure("read_incomplete");
  return data;
}
async function parent<T extends { id: string }>(
  sb: Client,
  id: string,
  columns: string,
  schema: z.ZodType<T>,
) {
  const r = await receipt(
    sb.from("sessions").select(columns).eq("id", id).maybeSingle(),
    "session_read_failed",
  );
  if (r.data === null) throw new ReadFailure("not_found");
  const row = parsed(schema, r.data);
  if (!same(row.id, id)) throw new ReadFailure("read_incomplete");
  return row;
}
async function mine(sb: Client, id: string, actor: string) {
  const r = await receipt(
    sb
      .from("session_participants")
      .select("session_id,user_id,status,attended_at")
      .eq("session_id", id)
      .eq("user_id", actor)
      .maybeSingle(),
    "read_failed",
  );
  if (r.data === null) return null;
  const p = parsed(myRow, r.data);
  if (!same(p.session_id, id) || !same(p.user_id, actor)) throw new ReadFailure("read_incomplete");
  return p;
}
async function roster(sb: Client, id: string) {
  const r = await receipt(
    sb
      .from("session_participants")
      .select("session_id,user_id,status", { count: "exact" })
      .eq("session_id", id)
      .order("user_id", { ascending: true })
      .limit(1001),
    "read_failed",
  );
  const rows = parsed(z.array(rosterRow).max(1000), r.data);
  if (!Object.hasOwn(r, "count") || r.count !== rows.length)
    throw new ReadFailure("read_incomplete");
  let last: string | undefined;
  for (const row of rows) {
    const key = row.user_id.toLowerCase();
    if (!same(row.session_id, id) || (last !== undefined && key <= last))
      throw new ReadFailure("read_incomplete");
    last = key;
  }
  // An exact count is a provider contract, not proof against a clipped prefix.
  // Check the next key independently; never claim a complete result on a tail.
  const query = sb
    .from("session_participants")
    .select("session_id,user_id,status", { count: "exact" })
    .eq("session_id", id)
    .order("user_id", { ascending: true });
  const tail = await receipt((last ? query.gt("user_id", last) : query).limit(1), "read_failed");
  if (
    !Object.hasOwn(tail, "count") ||
    tail.count !== 0 ||
    !Array.isArray(tail.data) ||
    tail.data.length !== 0
  )
    throw new ReadFailure("read_incomplete");
  // A count-only request cross-checks row-returning queries and their row caps.
  const total = await receipt(
    sb
      .from("session_participants")
      .select("user_id", { count: "exact", head: true })
      .eq("session_id", id),
    "read_failed",
  );
  if (total.data !== null || !Object.hasOwn(total, "count") || total.count !== rows.length)
    throw new ReadFailure("read_incomplete");
  // The checks depend on honest provider receipts; separate reads are not a snapshot.
  return rows;
}
async function occupancy(sb: Client, id: string) {
  // Canonical 20260926120000 aggregate: visibility scoped, no roster identifiers,
  // counts only persisted joined/attended rows. No fallback to guessed capacity.
  const r = await receipt(sb.rpc("get_session_occupancy", { _session_ids: [id] }), "read_failed");
  const rows = parsed(
    z.array(z.object({ session_id: uuid, joined_count: count }).strict()).length(1),
    r.data,
  );
  if (!same(rows[0].session_id, id)) throw new ReadFailure("read_incomplete");
  return rows[0].joined_count;
}
function closure(s: Parent, now: number) {
  if (s.status === "cancelled") return "cancelled" as const;
  if (
    s.status === "completed" ||
    (s.end_at ? Date.parse(s.end_at) : Date.parse(s.start_at) + 2 * 3600000) < now
  )
    return "ended" as const;
  return null;
}
function qr(s: Parent, p: Participant | null, now: number) {
  const provenance = attendanceProvenance(p),
    verified = provenance === "verified",
    closed = closure(s, now);
  const common = {
    checked_in: verified,
    membership_status: p?.status ?? null,
    attendance_provenance: provenance,
  };
  if (verified && p?.attended_at)
    return qrSchema.parse({
      ...common,
      status: "checked_in",
      checked_in_at: p.attended_at,
      message: "A QR-backed attendance record exists.",
    });
  const status = closed ?? (isOccupiedSeatStatus(p?.status) ? "pending" : "not_joined");
  const message =
    closed === "cancelled"
      ? "This session was cancelled; check-in is closed."
      : closed === "ended"
        ? "This session has ended; check-in is closed."
        : provenance === "host_attested"
          ? "Host-attested attendance is recorded, but it is not a verified QR record or reward receipt."
          : p?.status === "waitlist"
            ? "You are on the waitlist. Wait for a confirmed seat before QR check-in."
            : p?.status === "kicked"
              ? "You do not hold a seat. Contact the host about eligibility."
              : !isOccupiedSeatStatus(p?.status)
                ? "Join the session first; you do not hold a confirmed seat."
                : "Open your session in ILWIR to check current QR eligibility, payment requirements and the check-in window.";
  return qrSchema.parse({ ...common, status, message });
}
async function prayer(s: z.infer<typeof guidanceRow>) {
  const valid = isValidCoord(s.lat, s.lng);
  const value = parsed(
    prayerSchema,
    await prayerContextFor(valid ? s.lat : null, valid ? s.lng : null),
  );
  if (value.mosque?.found && value.mosque.stale_since) {
    return parsed(prayerSchema, {
      ...value,
      confidence: "low",
      note: value.note + " Cached mosque result; verify in Deen.",
    });
  }
  return value;
}
const feeText = (s: z.infer<typeof guidanceRow>) =>
  s.fee_cents === 0 ? "Free" : (s.fee_cents / 100).toFixed(2) + " " + s.currency;
const arriveBy = (s: Parent) => new Date(Date.parse(s.start_at) - 15 * 60000).toISOString();
function next(s: Parent, p: Participant | null, now: number) {
  const closed = closure(s, now),
    prov = attendanceProvenance(p);
  if (closed === "cancelled") return "This session was cancelled. Find another nearby session.";
  if (closed === "ended")
    return "This session has ended. Open the recap or find another nearby session.";
  if (prov === "verified") return "You're checked in. Focus on the game.";
  if (prov === "host_attested")
    return "Host-attested attendance is recorded. Check the app for QR verification and any reward receipt.";
  if (p?.status === "waitlist") return "Wait for a confirmed seat before going to check in.";
  if (p?.status === "kicked") return "Contact the host about eligibility; you do not hold a seat.";
  if (!isOccupiedSeatStatus(p?.status)) return "Check session eligibility and join first.";
  return "Open your session, aim to arrive 15 min early, and check current QR eligibility in ILWIR.";
}
export async function readMatchDay(sb: Client, id: string, actor: string, now = Date.now()) {
  const s = await parent(sb, id, guidanceColumns, guidanceRow),
    p = await mine(sb, id, actor);
  const q = qr(s, p, now),
    closed = closure(s, now),
    context = await prayer(s);
  const address = [s.venue_name, s.venue_address, s.city].filter(Boolean).join(", ");
  const mapsUrl = isValidCoord(s.lat, s.lng)
    ? "https://www.openstreetmap.org/?mlat=" +
      s.lat +
      "&mlon=" +
      s.lng +
      "#map=18/" +
      s.lat +
      "/" +
      s.lng
    : null;
  return output(matchDaySchema, {
    session_id: id,
    checklist: [
      {
        step: "Arrive by",
        value: arriveBy(s),
        note: closed
          ? "Session closed; historical suggested arrival time."
          : "15 minutes before kick-off.",
      },
      { step: "Venue", value: address, directions_url: mapsUrl },
      {
        step: "Fee",
        value: closed
          ? "Listed fee: " + feeText(s) + ". Check saved payment details in ILWIR."
          : s.fee_cents === 0
            ? "Free entry."
            : "Bring fee: " + feeText(s),
      },
      {
        step: "QR check-in",
        value: q.checked_in ? "QR-backed record at " + q.checked_in_at + "." : q.message,
      },
      {
        step: "Prayer",
        value: context.note,
        qibla_deg: context.qibla?.bearing_deg ?? null,
        qibla_compass: context.qibla?.compass ?? null,
        nearest_mosque: context.mosque?.found
          ? {
              name: context.mosque.name,
              distance_m: context.mosque.distance_m,
              osm_url: context.mosque.osm_url,
            }
          : null,
      },
      { step: "Kit", value: "Modest kit, water, indoor/outdoor shoes for the sport." },
    ],
    where_to_go_next: next(s, p, now),
    player_pledge:
      "No ego. Iman · Leadership · Workrate · Ikhlas · Respect. Leave the court better than you found it.",
  });
}
export async function readSessionBrief(sb: Client, id: string, actor: string, now = Date.now()) {
  const s = await parent(sb, id, briefColumns, briefRow),
    p = await mine(sb, id, actor),
    occupied = await occupancy(sb, id);
  const joined = isOccupiedSeatStatus(p?.status);
  if (joined && occupied === 0) throw new ReadFailure("read_incomplete");
  const spots = Math.max(0, s.capacity - occupied);
  const context = await prayer(s),
    q = qr(s, p, now),
    fee = feeText(s);
  const { joins_locked: locked, ...session } = s;
  let action = next(s, p, now);
  if (!closure(s, now) && !joined && p?.status !== "waitlist" && p?.status !== "kicked") {
    action = same(s.host_id, actor)
      ? "Open host tools. Seat yourself only if eligible."
      : locked
        ? "Joining is locked; contact the host for the next step."
        : spots > 0
          ? "Seats appear available. Check eligibility and confirm to join."
          : "Session is full. Try another nearby session.";
  }
  // Sequential caller-visible reads, not a transactional availability guarantee.
  return output(sessionBriefSchema, {
    session,
    spots_left: spots,
    joined,
    fee_text: fee,
    qr_check_in: q,
    prayer: context,
    brief: {
      what: (s.sports?.name ?? "Session") + " — " + s.title,
      when: s.start_at,
      where: [s.venue_name, s.city].filter(Boolean).join(", "),
      fee,
      spots: spots + " of " + s.capacity + " left",
      access: s.access,
      prayer: context.note,
    },
    where_to_go_next: action,
    next_action: action,
  });
}
// The original tool permits signed-in RLS-visible viewers. The canonical
// 20261022095000 grants explicitly preserve identity/status roster visibility
// for such viewers, while excluding private payment and moderation columns.
export async function readMySessionDetail(sb: Client, id: string) {
  const s = await parent(sb, id, detailColumns, detailRow),
    rows = await roster(sb, id);
  return output(mySessionDetailSchema, {
    session: s,
    participants: rows.map((row) => ({ user_id: row.user_id, status: row.status })),
  });
}
export function sessionGuidanceFailure(e: unknown) {
  const code =
    e instanceof ReadFailure ? e.code : e instanceof z.ZodError ? "read_incomplete" : "read_failed";
  return errorResult(
    code === "not_found"
      ? "Session not found or not visible to you."
      : "Could not verify session details. Reload the session before acting.",
    code,
  );
}
