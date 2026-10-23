import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import { maskPulseText } from "./_admin-pulse";
import { maskEmail, maskPhone } from "./_mask";
import { guardStaffError, requireStaff, STAFF_ROLES } from "./_staff";
import { resolveSessionSportId } from "./find-sessions";
import { listStaffSessions } from "@/lib/admin-sessions-list.functions";

/** Roles that may see non-public sessions through the fallback reader. */
const ADMIN_ROLES = new Set(["admin", "super_admin"]);

function sanitizeSessionRow(row: Record<string, any>) {
  return {
    id: typeof row.id === "string" ? row.id : null,
    host_id: typeof row.host_id === "string" ? row.host_id : null,
    title: maskPulseText(row.title ?? "", 160) ?? "",
    status: typeof row.status === "string" ? row.status : null,
    capacity: typeof row.capacity === "number" ? row.capacity : null,
    fee_cents: typeof row.fee_cents === "number" ? row.fee_cents : 0,
    currency: typeof row.currency === "string" ? row.currency : "SGD",
    city: maskPulseText(row.city ?? null, 120),
    venue_name: maskPulseText(row.venue_name ?? null, 160),
    start_at: typeof row.start_at === "string" ? row.start_at : null,
    end_at: typeof row.end_at === "string" ? row.end_at : null,
    visibility: typeof row.visibility === "string" ? row.visibility : null,
    sport_id: typeof row.sport_id === "string" ? row.sport_id : null,
    host_email: row.host_email ? maskEmail(String(row.host_email)) : undefined,
    host_phone: row.host_phone ? maskPhone(String(row.host_phone)) : undefined,
  };
}

export default defineTool({
  name: "admin_sessions",
  title: "ILWIR Staff: list sessions",
  description:
    "Staff read-only directory of ILWIR sessions with status, city, sport, and title search filters. Masks host contact details and requires an audit reason.",
  inputSchema: {
    status: z
      .string()
      .trim()
      .max(40)
      .optional()
      .describe("Optional session status filter (e.g. 'published', 'cancelled', 'completed', or 'all')."),
    city: z.string().trim().max(80).optional().describe("Optional city substring filter."),
    sport: z.string().trim().max(60).optional().describe("Optional sport slug, name, or UUID."),
    search: z.string().trim().max(120).optional().describe("Optional title/venue search query."),
    limit: z.number().int().min(1).max(100).optional().describe("Max rows to return (default 25, max 100)."),
    reason: z.string().trim().min(8).max(500).describe("Audit reason for inspecting staff sessions (8-500 chars)."),
  },
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: async (input, ctx) => {
    const guard = await requireStaff(ctx, STAFF_ROLES);
    if ("error" in guard) return guardStaffError(guard);

    const limit = Math.min(Math.max(input.limit ?? 25, 1), 100);
    const listFn = listStaffSessions as unknown as (args: { data: Record<string, unknown> }) => Promise<any>;

    if (typeof listFn === "function") {
      try {
        const result = await listFn({
          data: {
            status: input.status,
            city: input.city,
            sport: input.sport,
            search: input.search,
            limit,
            reason: input.reason,
          },
        });
        const rawRows = Array.isArray(result)
          ? result
          : Array.isArray(result?.rows)
            ? result.rows
            : Array.isArray(result?.sessions)
              ? result.sessions
              : [];
        const sessions = rawRows.map((row: Record<string, any>) => sanitizeSessionRow(row));
        return jsonResult({
          sessions,
          count: sessions.length,
          reason: input.reason,
        });
      } catch (err: any) {
        return errorResult(err?.message || "Could not list staff sessions.", "sessions_list_not_available");
      }
    }

    const sb = supabaseServiceRole();
    let query = (sb as any)
      .from("sessions")
      .select(
        "id, host_id, title, status, capacity, fee_cents, currency, city, venue_name, start_at, end_at, visibility, sport_id",
      )
      .order("start_at", { ascending: false })
      .limit(limit);
    // Fallback reader: only public sessions unless the caller is an admin.
    if (!ADMIN_ROLES.has(guard.role)) {
      query = query.eq("visibility", "public");
    }

    if (input.status && input.status !== "all") {
      query = query.eq("status", input.status);
    }
    if (input.city) {
      query = query.ilike("city", `%${input.city}%`);
    }
    if (input.search) {
      query = query.ilike("title", `%${input.search}%`);
    }
    if (input.sport) {
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(input.sport);
      if (isUuid) {
        query = query.eq("sport_id", input.sport);
      } else {
        const resolved = await resolveSessionSportId(sb as any, input.sport);
        if (resolved.id) {
          query = query.eq("sport_id", resolved.id);
        } else if (!resolved.unknown) {
          return jsonResult({ sessions: [], count: 0, reason: input.reason });
        }
      }
    }

    const { data, error } = await query;
    if (error) {
      return errorResult("Could not load staff sessions right now.", "sessions_read_unavailable");
    }

    const sessions = ((data ?? []) as Array<Record<string, any>>).map((row) => sanitizeSessionRow(row));
    return jsonResult({
      sessions,
      count: sessions.length,
      reason: input.reason,
    });
  },
});
