/**
 * Admin Security Findings — server functions.
 *
 * DB-backed replacement for the former localStorage-only Security Findings
 * page. Admin-gated via `has_role(_role='admin')`. Also see the
 * `admin_security_findings`, `admin_linter_warnings`, and
 * `admin_security_scan_meta` tables (RLS: admin only).
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

async function assertAdmin(supabase: any, userId: string) {
  const { data, error } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (error || data !== true) throw new Error("Forbidden: admin only");
}

const Severity = z.enum(["critical", "high", "medium", "low", "info"]);
const Status = z.enum(["open", "fixed", "ignored"]);

export type FindingRow = {
  id: string;
  internal_id: string;
  scanner_name: string;
  severity: z.infer<typeof Severity>;
  title: string;
  description: string;
  status: z.infer<typeof Status>;
  added_at: string;
  updated_at: string;
};

export type LinterWarningRow = {
  id: string;
  code: string;
  label: string;
  target: string;
  note: string | null;
  seen_at: string;
};

export type ScanMetaRow = {
  last_scan_at: string | null;
  last_scan_status: "idle" | "running" | "ok" | "failed";
  last_scan_note: string;
};

export const listSecurityFindings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin((context as any).supabase, (context as any).userId);
    const [{ data: findings }, { data: warnings }, { data: meta }] = await Promise.all([
      supabaseAdmin
        .from("admin_security_findings" as any)
        .select("*")
        .order("added_at", { ascending: false }),
      supabaseAdmin
        .from("admin_linter_warnings" as any)
        .select("*")
        .order("seen_at", { ascending: false }),
      supabaseAdmin
        .from("admin_security_scan_meta" as any)
        .select("last_scan_at,last_scan_status,last_scan_note")
        .eq("id", 1)
        .maybeSingle(),
    ]);
    return {
      findings: (findings ?? []) as unknown as FindingRow[],
      warnings: (warnings ?? []) as unknown as LinterWarningRow[],
      meta:
        (meta as ScanMetaRow | null) ??
        { last_scan_at: null, last_scan_status: "idle", last_scan_note: "" },
    };
  });

export const addSecurityFinding = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        internal_id: z.string().trim().min(1).max(160),
        scanner_name: z.string().trim().min(1).max(120),
        severity: Severity,
        title: z.string().trim().min(1).max(240),
        description: z.string().max(4000).optional().default(""),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin((context as any).supabase, (context as any).userId);
    const { data: row, error } = await supabaseAdmin
      .from("admin_security_findings" as any)
      .upsert(
        {
          internal_id: data.internal_id,
          scanner_name: data.scanner_name,
          severity: data.severity,
          title: data.title,
          description: data.description ?? "",
          status: "open",
        } as never,
        { onConflict: "internal_id" },
      )
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return row as unknown as FindingRow;
  });

export const updateSecurityFinding = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        id: z.string().uuid(),
        status: Status.optional(),
        severity: Severity.optional(),
        title: z.string().trim().min(1).max(240).optional(),
        description: z.string().max(4000).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin((context as any).supabase, (context as any).userId);
    const patch: Record<string, unknown> = {};
    if (data.status) patch.status = data.status;
    if (data.severity) patch.severity = data.severity;
    if (data.title) patch.title = data.title;
    if (data.description !== undefined) patch.description = data.description;
    if (Object.keys(patch).length === 0) return { ok: true as const };
    const { error } = await supabaseAdmin
      .from("admin_security_findings" as any)
      .update(patch as never)
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

export const deleteSecurityFinding = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin((context as any).supabase, (context as any).userId);
    const { error } = await supabaseAdmin
      .from("admin_security_findings" as any)
      .delete()
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

export const addLinterWarning = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        code: z.string().trim().min(1).max(80),
        label: z.string().trim().min(1).max(160),
        target: z.string().trim().min(1).max(240),
        note: z.string().max(2000).optional(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin((context as any).supabase, (context as any).userId);
    const { data: row, error } = await supabaseAdmin
      .from("admin_linter_warnings" as any)
      .insert({
        code: data.code,
        label: data.label,
        target: data.target,
        note: data.note ?? null,
      } as never)
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return row as unknown as LinterWarningRow;
  });

export const deleteLinterWarning = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await assertAdmin((context as any).supabase, (context as any).userId);
    const { error } = await supabaseAdmin
      .from("admin_linter_warnings" as any)
      .delete()
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

export const setSecurityScanMeta = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        last_scan_status: z.enum(["idle", "running", "ok", "failed"]),
        last_scan_note: z.string().max(1000).optional().default(""),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin((context as any).supabase, (context as any).userId);
    const { error } = await supabaseAdmin
      .from("admin_security_scan_meta" as any)
      .upsert(
        {
          id: 1,
          last_scan_at: new Date().toISOString(),
          last_scan_status: data.last_scan_status,
          last_scan_note: data.last_scan_note ?? "",
        } as never,
        { onConflict: "id" },
      );
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });
