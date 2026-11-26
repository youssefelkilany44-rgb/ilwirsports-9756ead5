import { defineTool } from "@lovable.dev/mcp-js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { isOccupiedSeatStatus } from "@/lib/attendance.functions";
import { attendanceProvenance } from "@/lib/sessions/attendance-verification";
import { validTimestamp } from "./_audit-page-cursor";
import { supabaseForUser, errorResult, jsonResult } from "./_admin";

const id = z.string().uuid();
const timestamp = z.string().max(64).refine(validTimestamp);
const membership = z.enum(["joined", "waitlist", "left", "kicked", "attended"]);
const lifecycle = z.enum(["scheduled", "live", "completed", "cancelled"]);
const sessionRow = z
  .object({
    id,
    title: z.string().min(1).max(500),
    start_at: timestamp,
    venue_name: z.string().max(500).nullable(),
    city: z.string().max(200).nullable(),
    status: lifecycle,
  })
  .strict();
const participantRow = z
  .object({
    session_id: id,
    user_id: id,
    status: membership,
    attended_at: timestamp.nullable(),
  })
  .strict();
const inputSchema = z.object({ session_id: id }).strict();
const wire = z
  .object({
    session_id: id,
    session_title: z.string().min(1).max(500),
    joined: z.boolean(),
    checked_in: z.boolean(),
    status: z.enum(["not_joined", "pending", "checked_in"]),
    membership_status: membership.nullable(),
    session_status: lifecycle,
    attendance_provenance: z.enum(["verified", "host_attested", "not_attended"]),
    next_step: z.string().min(1).max(1000),
    checked_in_at: timestamp.optional(),
    arrive_by: timestamp.optional(),
    where: z.string().max(800).optional(),
  })
  .strict();
const checkedWire = wire.superRefine((value, ctx) => {
  const joined = isOccupiedSeatStatus(value.membership_status);
  const verified = value.attendance_provenance === "verified";
  const attested = value.attendance_provenance === "host_attested";
  if (
    joined !== value.joined ||
    verified !== value.checked_in ||
    (verified || attested) !== (value.membership_status === "attended") ||
    (value.checked_in_at !== undefined) !== verified ||
    value.status !== (verified ? "checked_in" : joined ? "pending" : "not_joined")
  ) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Inconsistent attendance evidence" });
  }
});

class ReadFailure extends Error {
  constructor(readonly code: "read_failed" | "read_incomplete" | "not_found") {
    super(code);
  }
}
const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const sameId = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
async function readOne<T>(query: PromiseLike<unknown>, schema: z.ZodType<T>): Promise<T | null> {
  let receipt: unknown;
  try {
    receipt = await query;
  } catch {
    throw new ReadFailure("read_failed");
  }
  if (!record(receipt) || !Object.hasOwn(receipt, "data") || !Object.hasOwn(receipt, "error"))
    throw new ReadFailure("read_incomplete");
  if (receipt.error !== null)
    throw new ReadFailure(record(receipt.error) ? "read_failed" : "read_incomplete");
  if (receipt.data === null) return null;
  const parsed = schema.safeParse(receipt.data);
  if (!parsed.success) throw new ReadFailure("read_incomplete");
  return parsed.data;
}

async function readCheckIn(sb: Pick<SupabaseClient, "from">, sessionId: string, actor: string) {
  const s = await readOne(
    sb
      .from("sessions")
      .select("id,title,start_at,venue_name,city,status")
      .eq("id", sessionId)
      .maybeSingle(),
    sessionRow,
  );
  if (!s) throw new ReadFailure("not_found");
  if (!sameId(s.id, sessionId)) throw new ReadFailure("read_incomplete");
  const p = await readOne(
    sb
      .from("session_participants")
      .select("session_id,user_id,status,attended_at")
      .eq("session_id", sessionId)
      .eq("user_id", actor)
      .maybeSingle(),
    participantRow,
  );
  if (p && (!sameId(p.session_id, sessionId) || !sameId(p.user_id, actor)))
    throw new ReadFailure("read_incomplete");

  const joined = isOccupiedSeatStatus(p?.status);
  const provenance = attendanceProvenance(p);
  const verified = provenance === "verified";
  const common = {
    session_id: sessionId,
    session_title: s.title,
    joined,
    checked_in: verified,
    status: verified ? "checked_in" : joined ? "pending" : "not_joined",
    membership_status: p?.status ?? null,
    session_status: s.status,
    attendance_provenance: provenance,
  };
  const closed = s.status === "cancelled" || s.status === "completed";
  const closedNote =
    "This session is closed to new check-ins. Open ILWIR to view its saved details.";
  if (verified && p?.attended_at)
    return checkedWire.parse({
      ...common,
      checked_in_at: p.attended_at,
      next_step: "A QR-backed attendance record exists. Enjoy the session and respect the venue.",
    });
  if (provenance === "host_attested")
    return checkedWire.parse({
      ...common,
      next_step:
        "Host-attested attendance is recorded, but there is no verified QR check-in timestamp. This is not proof of reward credit.",
    });
  if (!joined)
    return checkedWire.parse({
      ...common,
      next_step: closed
        ? closedNote
        : p?.status === "waitlist"
          ? "You are on the waitlist. Wait for a confirmed seat before using QR check-in."
          : p?.status === "kicked"
            ? "You do not hold a seat. Contact the host about eligibility."
            : "Join this session first. Ask ILWIR: 'join this session'.",
    });
  const arriveBy = new Date(Date.parse(s.start_at) - 15 * 60_000).toISOString();
  return checkedWire.parse({
    ...common,
    arrive_by: arriveBy,
    where: [s.venue_name, s.city].filter(Boolean).join(", "),
    next_step: closed
      ? closedNote
      : "Open your session in ILWIR for current QR eligibility, payment requirements and the check-in window. This read does not issue a QR.",
  });
}

export default defineTool({
  name: "get_my_qr_check_in_status",
  title: "Ask ILWIR: my QR check-in status",
  description:
    "Signed-in read-only view of your own caller-visible session and attendance. Distinguishes an occupied seat, waitlist, departed membership, QR-backed attendance and host-attested attendance. Does not issue a QR, unlock payment or establish XP/reward eligibility.",
  inputSchema: inputSchema.shape,
  outputSchema: wire.shape,
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    let actor: string;
    try {
      const checked = id.safeParse(ctx.getUserId());
      const token = ctx.getToken();
      if (
        ctx.isAuthenticated() !== true ||
        !checked.success ||
        typeof token !== "string" ||
        !token.trim()
      )
        return errorResult("Please sign in first.", "unauthenticated");
      actor = checked.data;
    } catch {
      return errorResult("Please sign in first.", "unauthenticated");
    }
    const request = inputSchema.safeParse(input);
    if (!request.success) return errorResult("Provide a valid session ID.", "invalid_input");
    try {
      return jsonResult(await readCheckIn(supabaseForUser(ctx), request.data.session_id, actor));
    } catch (error) {
      const code =
        error instanceof ReadFailure
          ? error.code
          : error instanceof z.ZodError
            ? "read_incomplete"
            : "read_failed";
      return errorResult(
        code === "not_found"
          ? "Session not found or not visible to you."
          : "Could not verify your check-in status. Reload the session before acting.",
        code,
      );
    }
  },
});
