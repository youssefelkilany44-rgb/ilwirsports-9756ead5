/**
 * Resend (auth.ilwirsports.app) health checks for the Admin Email Health dashboard.
 *
 * Auth mail flows through Supabase Auth → Resend SMTP. This file talks to
 * Resend's REST API using RESEND_API_KEY to surface:
 *   - domain verification status (SPF/DKIM/DMARC records + verified flag)
 *   - recent send / bounce / complaint counts
 *
 * If RESEND_API_KEY is not yet configured the server fn returns a
 * `not_configured` shape instead of throwing — the dashboard renders a
 * setup CTA in that case.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { AUTH_DOMAIN } from "@/lib/email/router";

const RESEND_API = "https://api.resend.com";

type DnsRecord = {
  record: string;
  name: string;
  type: string;
  ttl?: string | number;
  status?: string;
  value: string;
  priority?: number;
};

type DomainStatus = {
  configured: boolean;
  domain: string;
  resendDomainId?: string;
  status?: string; // pending | verified | failed | temporary_failure | not_started
  region?: string;
  createdAt?: string;
  records?: DnsRecord[];
  error?: string;
};

type EmailStats = {
  configured: boolean;
  windowHours: number;
  total: number;
  delivered: number;
  bounced: number;
  complained: number;
  opened: number;
  clicked: number;
  deliveryRate: number; // 0..1
  bounceRate: number; // 0..1
  complaintRate: number; // 0..1
  error?: string;
};

async function resendFetch(path: string, init?: RequestInit) {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error("RESEND_API_KEY not configured");
  const res = await fetch(`${RESEND_API}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${key}`,
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Resend ${res.status}: ${body.slice(0, 200)}`);
  }
  return res.json();
}

export const getAuthDomainHealth = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async (): Promise<DomainStatus> => {
    if (!process.env.RESEND_API_KEY) {
      return { configured: false, domain: AUTH_DOMAIN };
    }
    try {
      const list = await resendFetch("/domains");
      const match = (list?.data ?? []).find(
        (d: any) => d.name?.toLowerCase() === AUTH_DOMAIN.toLowerCase(),
      );
      if (!match) {
        return {
          configured: true,
          domain: AUTH_DOMAIN,
          status: "not_started",
          error: `Domain ${AUTH_DOMAIN} not added to Resend yet.`,
        };
      }
      // Fetch details for DNS records
      const detail = await resendFetch(`/domains/${match.id}`);
      return {
        configured: true,
        domain: AUTH_DOMAIN,
        resendDomainId: match.id,
        status: detail.status ?? match.status,
        region: detail.region ?? match.region,
        createdAt: detail.created_at ?? match.created_at,
        records: detail.records ?? [],
      };
    } catch (e: any) {
      return {
        configured: true,
        domain: AUTH_DOMAIN,
        error: e?.message ?? "Failed to query Resend.",
      };
    }
  });

export const getAuthEmailStats = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { windowHours?: number }) => ({
    windowHours: Math.max(1, Math.min(720, input?.windowHours ?? 168)),
  }))
  .handler(async ({ data }): Promise<EmailStats> => {
    if (!process.env.RESEND_API_KEY) {
      return {
        configured: false,
        windowHours: data.windowHours,
        total: 0,
        delivered: 0,
        bounced: 0,
        complained: 0,
        opened: 0,
        clicked: 0,
        deliveryRate: 0,
        bounceRate: 0,
        complaintRate: 0,
      };
    }
    try {
      // Resend's /emails list returns recent emails. We page once (limit 100)
      // and aggregate. For higher-fidelity stats wire a webhook into
      // suppressed_emails / a resend_email_events table later.
      const list = await resendFetch(`/emails?limit=100`);
      const since = Date.now() - data.windowHours * 3600 * 1000;
      const items: any[] = (list?.data ?? []).filter((e: any) => {
        const ts = new Date(e.created_at ?? e.last_event_at ?? 0).getTime();
        return ts >= since;
      });
      const total = items.length;
      const delivered = items.filter((e) => e.last_event === "delivered").length;
      const bounced = items.filter((e) => e.last_event === "bounced").length;
      const complained = items.filter((e) => e.last_event === "complained").length;
      const opened = items.filter((e) => e.last_event === "opened").length;
      const clicked = items.filter((e) => e.last_event === "clicked").length;
      const rate = (n: number) => (total > 0 ? n / total : 0);
      return {
        configured: true,
        windowHours: data.windowHours,
        total,
        delivered,
        bounced,
        complained,
        opened,
        clicked,
        deliveryRate: rate(delivered),
        bounceRate: rate(bounced),
        complaintRate: rate(complained),
      };
    } catch (e: any) {
      return {
        configured: true,
        windowHours: data.windowHours,
        total: 0,
        delivered: 0,
        bounced: 0,
        complained: 0,
        opened: 0,
        clicked: 0,
        deliveryRate: 0,
        bounceRate: 0,
        complaintRate: 0,
        error: e?.message ?? "Failed to query Resend.",
      };
    }
  });

/* ---- Lovable Emails (mail.ilwirsports.app) stats from email_send_log ---- */

type MailStats = {
  windowHours: number;
  total: number;
  sent: number;
  failed: number;
  suppressed: number;
  bounced: number;
  complained: number;
  pending: number;
  deliveryRate: number;
  bounceRate: number;
  suppressionCount: number;
};

export const getMailDomainStats = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { windowHours?: number }) => ({
    windowHours: Math.max(1, Math.min(720, input?.windowHours ?? 168)),
  }))
  .handler(async ({ data }): Promise<MailStats> => {
    const sinceIso = new Date(
      Date.now() - data.windowHours * 3600 * 1000,
    ).toISOString();

    // Deduplicate latest status per message_id by sorting desc and folding.
    const { data: rows } = await supabaseAdmin
      .from("email_send_log")
      .select("message_id, status, created_at")
      .gte("created_at", sinceIso)
      .order("created_at", { ascending: false })
      .limit(5000);

    const latest = new Map<string, string>();
    for (const r of rows ?? []) {
      const id = (r as any).message_id ?? `__${(r as any).created_at}`;
      if (!latest.has(id)) latest.set(id, (r as any).status);
    }
    const counts: Record<string, number> = {};
    for (const s of latest.values()) counts[s] = (counts[s] ?? 0) + 1;

    const total = latest.size;
    const sent = counts.sent ?? 0;
    const failed = (counts.failed ?? 0) + (counts.dlq ?? 0);
    const suppressed = counts.suppressed ?? 0;
    const bounced = counts.bounced ?? 0;
    const complained = counts.complained ?? 0;
    const pending = counts.pending ?? 0;

    const { count: suppressionCount } = await supabaseAdmin
      .from("suppressed_emails")
      .select("*", { count: "exact", head: true });

    const rate = (n: number) => (total > 0 ? n / total : 0);
    return {
      windowHours: data.windowHours,
      total,
      sent,
      failed,
      suppressed,
      bounced,
      complained,
      pending,
      deliveryRate: rate(sent),
      bounceRate: rate(bounced),
      suppressionCount: suppressionCount ?? 0,
    };
  });
