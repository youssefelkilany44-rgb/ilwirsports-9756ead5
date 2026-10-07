/**
 * Spec 017 FR-017-61 — admin contact directory (owner request 2026-10-07).
 *
 * Lets an ILWIR admin look up members' FULL mobile numbers through the MCP
 * connector, so the team can follow up (e.g. WhatsApp) about a session, an
 * order or a support case. Contact data is PII, so:
 *   - admin / super_admin only (requireAdmin — same guard as every admin_* tool);
 *   - every call is written to store_audit_log (who looked, what filter, how
 *     many rows) — the numbers themselves are NOT copied into the log;
 *   - each row carries a ready wa.me link so nobody hand-types numbers;
 *   - results are capped (≤ 200 per page) and paged.
 */
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, supabaseServiceRole, errorResult, jsonResult } from "./_admin";
import { logAdminMutation } from "./_admin-audit";

export default defineTool({
  name: "admin_user_contact_directory",
  title: "Admin: member contact directory (phone numbers)",
  description:
    "ADMIN ONLY. Returns members' full mobile numbers (E.164) with a WhatsApp link, for staff follow-up. Search by name / username / phone fragment, filter to members who joined a given session, or list everyone (paged). has_phone=false lists members who still need to add a number. Every lookup is audited. Never share these numbers outside ILWIR staff.",
  inputSchema: {
    search: z.string().trim().min(1).max(80).optional().describe("Name, username or part of a phone number."),
    user_id: z.string().uuid().optional(),
    session_id: z.string().uuid().optional().describe("Only members on this session's roster."),
    has_phone: z.boolean().optional().describe("true = only with a number, false = only missing a number."),
    limit: z.number().int().min(1).max(200).default(50),
    offset: z.number().int().min(0).default(0),
    purpose: z
      .string()
      .trim()
      .min(3)
      .max(160)
      .describe("Why you need the numbers (recorded in the audit log), e.g. 'remind players of venue change'."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ search, user_id, session_id, has_phone, limit, offset, purpose }, ctx) => {
    const g = await requireAdmin(ctx);
    if (!g.ok) return guardError(g);
    const admin = supabaseServiceRole() as any;

    let ids: string[] | null = null;
    if (session_id) {
      const { data: parts, error } = await admin
        .from("session_participants")
        .select("user_id, status")
        .eq("session_id", session_id);
      if (error) return errorResult("Could not read the session roster.", "roster_read_failed");
      ids = Array.from(new Set(((parts ?? []) as any[]).map((p) => p.user_id).filter(Boolean)));
      if (!ids.length) return jsonResult({ total: 0, members: [], note: "No one on this session's roster yet." });
    }

    let q = admin
      .from("profiles")
      .select("id, username, display_name, city, phone, phone_verified_at, created_at", { count: "exact" })
      .order("created_at", { ascending: false })
      .range(offset, offset + limit - 1);
    if (user_id) q = q.eq("id", user_id);
    if (ids) q = q.in("id", ids);
    if (has_phone === true) q = q.not("phone", "is", null).neq("phone", "");
    if (has_phone === false) q = q.or("phone.is.null,phone.eq.");
    if (search) {
      const s = search.replace(/[%,()]/g, " ").trim();
      const digits = s.replace(/[^\d]/g, "");
      const ors = [`display_name.ilike.%${s}%`, `username.ilike.%${s}%`];
      if (digits.length >= 3) ors.push(`phone.ilike.%${digits}%`);
      q = q.or(ors.join(","));
    }
    const { data, error, count } = await q;
    if (error) return errorResult("Could not read member contacts.", "profiles_read_failed");

    const members = ((data ?? []) as any[]).map((p) => {
      const phone = typeof p.phone === "string" && p.phone.trim() ? p.phone.trim() : null;
      const digits = phone ? phone.replace(/[^\d]/g, "") : null;
      return {
        user_id: p.id,
        display_name: p.display_name ?? null,
        username: p.username ?? null,
        city: p.city ?? null,
        phone,
        phone_verified: !!p.phone_verified_at,
        whatsapp_link: digits ? `https://wa.me/${digits}` : null,
        profile_link: p.username ? `https://ilwirsports.app/u/${p.username}` : null,
      };
    });

    await logAdminMutation(admin, g.userId, "mcp.admin_user_contact_directory", {
      tool: "admin_user_contact_directory",
      table: "profiles",
      rowCount: members.length,
      filters: { search: search ?? null, user_id: user_id ?? null, session_id: session_id ?? null, has_phone: has_phone ?? null, offset, limit },
      extra: { purpose, pii: "phone", values_logged: false },
    }).catch(() => {});

    return jsonResult({
      total: count ?? members.length,
      offset,
      returned: members.length,
      with_phone: members.filter((m) => m.phone).length,
      members,
      next_offset: count != null && offset + members.length < count ? offset + members.length : null,
      reminder: "Staff use only. Message members about ILWIR matters; never share or export these numbers.",
    });
  },
});
