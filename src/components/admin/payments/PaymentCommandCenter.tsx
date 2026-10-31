/**
 * The one admin payment command center.
 *
 * Mounted from /admin/store/settings. The existing HitpaySettingsPanel remains
 * the credential/mode authority; this component adds the global rail switches,
 * the domain matrix, WhatsApp/DuitNow contact fields and the live audit stream.
 * No second settings form and no second secret store.
 */
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { createSafeChannel } from "@/integrations/supabase/safe-channel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { HitpaySettingsPanel, HITPAY_SETTINGS_QUERY_KEY } from "@/components/admin/HitpaySettingsPanel";
import {
  getHitpayAdminSettings,
  updateDomainRuleFn,
  updatePaymentRailFn,
  updateWhatsAppDuitNowFn,
} from "@/lib/hitpay-settings.functions";
import {
  PAYMENT_DOMAINS,
  PAYMENT_RAILS,
  type HitpayAdminSettingsView,
  type PaymentDomain,
  type PaymentRail,
} from "@/lib/hitpay-settings.types";

const DOMAIN_LABEL: Record<PaymentDomain, string> = {
  store: "Store checkout",
  memberships: "Tier memberships",
  boosts: "Boost XP",
  flex_league: "Flex-League entries",
  team_league: "Team-League entries",
};

const RAIL_LABEL: Record<PaymentRail, string> = {
  hitpay: "HitPay",
  whatsapp: "WhatsApp",
  duitnow: "DuitNow",
};

const AUDIT_QUERY_KEY = ["payment-audit-stream"] as const;

type AuditRow = {
  id: string;
  created_at: string;
  action: string;
  previous_status: string | null;
  new_status: string | null;
  reason: string | null;
  provider?: string | null;
};

function usePaymentAuditStream() {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: AUDIT_QUERY_KEY,
    queryFn: async () => {
      const [audit, hooks, adminAudit] = await Promise.all([
        supabase
          .from("payment_audit_logs")
          .select("id, created_at, action, previous_status, new_status, reason")
          .order("created_at", { ascending: false })
          .limit(20),
        supabase
          .from("webhook_events")
          .select("id, created_at, event_type, signature_valid, http_status, provider")
          .order("created_at", { ascending: false })
          .limit(20),
        supabase
          .from("admin_audit_log")
          .select("id, created_at, action, resource_id, metadata")
          .like("action", "payment.%")
          .order("created_at", { ascending: false })
          .limit(20),
      ]);
      if (audit.error) throw audit.error;
      return {
        audit: (audit.data ?? []) as AuditRow[],
        adminAudit: (adminAudit.data ?? []) as Array<{
          id: string;
          created_at: string;
          action: string;
          resource_id: string | null;
          metadata: Record<string, unknown> | null;
        }>,
        hooks: (hooks.data ?? []) as Array<{
          id: string;
          created_at: string;
          event_type: string | null;
          signature_valid: boolean | null;
          http_status: number | null;
          provider: string | null;
        }>,
      };
    },
    refetchInterval: 30_000,
  });

  useEffect(() => {
    const cleanup = createSafeChannel(
      "admin-payment-audit",
      (ch) =>
        ch.on(
          "postgres_changes",
          { event: "*", schema: "public", table: "payment_audit_logs" },
          () => void qc.invalidateQueries({ queryKey: AUDIT_QUERY_KEY }),
        ),
      (status) => {
        if (status === "SUBSCRIBED") void qc.invalidateQueries({ queryKey: AUDIT_QUERY_KEY });
      },
    );
    return cleanup;
  }, [qc]);

  return query;
}

export function PaymentCommandCenter() {
  const qc = useQueryClient();
  const load = useServerFn(getHitpayAdminSettings);
  const setRail = useServerFn(updatePaymentRailFn);
  const setDomain = useServerFn(updateDomainRuleFn);
  const setContact = useServerFn(updateWhatsAppDuitNowFn);
  const audit = usePaymentAuditStream();

  const { data, isLoading, isError, refetch } = useQuery<HitpayAdminSettingsView>({
    queryKey: HITPAY_SETTINGS_QUERY_KEY,
    queryFn: () => load(),
  });

  const [whatsapp, setWhatsapp] = useState("");
  const [accountName, setAccountName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [qrUrl, setQrUrl] = useState("");

  useEffect(() => {
    if (!data) return;
    setWhatsapp(data.whatsappNumber ?? "");
    setAccountName(data.duitnowAccountName ?? "");
    setAccountNumber(data.duitnowAccountNumber ?? "");
    setQrUrl(data.duitnowQrImageUrl ?? "");
  }, [data]);

  const railMut = useMutation({
    mutationFn: (input: { rail: PaymentRail; enabled: boolean }) => setRail({ data: input }),
    onMutate: async (input) => {
      await qc.cancelQueries({ queryKey: HITPAY_SETTINGS_QUERY_KEY });
      const previous = qc.getQueryData<HitpayAdminSettingsView>(HITPAY_SETTINGS_QUERY_KEY);
      if (previous) {
        qc.setQueryData(HITPAY_SETTINGS_QUERY_KEY, {
          ...previous,
          hitpayEnabled: input.rail === "hitpay" ? input.enabled : previous.hitpayEnabled,
          whatsappEnabled: input.rail === "whatsapp" ? input.enabled : previous.whatsappEnabled,
          duitnowEnabled: input.rail === "duitnow" ? input.enabled : previous.duitnowEnabled,
        });
      }
      return { previous };
    },
    onError: (error, _input, ctx) => {
      if (ctx?.previous) qc.setQueryData(HITPAY_SETTINGS_QUERY_KEY, ctx.previous);
      toast.error(error instanceof Error ? error.message : "The rail could not be changed.");
    },
    onSuccess: (_result, input) => toast.success(`${RAIL_LABEL[input.rail]} ${input.enabled ? "enabled" : "disabled"}`),
    onSettled: () => qc.invalidateQueries({ queryKey: HITPAY_SETTINGS_QUERY_KEY }),
  });

  const domainMut = useMutation({
    mutationFn: (input: { domain: PaymentDomain; rail: PaymentRail; enabled: boolean }) =>
      setDomain({ data: input }),
    onMutate: async (input) => {
      await qc.cancelQueries({ queryKey: HITPAY_SETTINGS_QUERY_KEY });
      const previous = qc.getQueryData<HitpayAdminSettingsView>(HITPAY_SETTINGS_QUERY_KEY);
      if (previous) {
        qc.setQueryData(HITPAY_SETTINGS_QUERY_KEY, {
          ...previous,
          domainRules: {
            ...previous.domainRules,
            [input.domain]: {
              ...previous.domainRules[input.domain],
              [input.rail]: input.enabled,
            },
          },
        });
      }
      return { previous };
    },
    onError: (error, _input, ctx) => {
      if (ctx?.previous) qc.setQueryData(HITPAY_SETTINGS_QUERY_KEY, ctx.previous);
      toast.error(error instanceof Error ? error.message : "The domain rule could not be changed.");
    },
    onSettled: () => qc.invalidateQueries({ queryKey: HITPAY_SETTINGS_QUERY_KEY }),
  });

  const contactMut = useMutation({
    mutationFn: () =>
      setContact({
        data: {
          whatsappNumber: whatsapp.trim() || null,
          duitnowAccountName: accountName.trim() || null,
          duitnowAccountNumber: accountNumber.trim() || null,
          duitnowQrImageUrl: qrUrl.trim() || null,
        },
      }),
    onSuccess: () => {
      toast.success("WhatsApp and DuitNow settings saved.");
      qc.invalidateQueries({ queryKey: HITPAY_SETTINGS_QUERY_KEY });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not save contact settings."),
  });

  if (isLoading) {
    return <section className="rounded-2xl border border-border bg-card p-5 text-sm text-mist">Loading payment rails…</section>;
  }
  if (isError || !data) {
    return (
      <section className="rounded-2xl border border-rose-500/40 bg-card p-5">
        <p className="text-sm text-rose-300">Payment settings could not be loaded. Nothing was changed.</p>
        <Button variant="outline" className="mt-3 min-h-11" onClick={() => refetch()}>
          Try again
        </Button>
      </section>
    );
  }

  return (
    <section className="space-y-5">
      <header className="rounded-2xl border border-emerald-500/25 bg-gradient-to-br from-[#0B0E14] via-card to-[#0B0E14] p-5">
        <p className="text-[10px] uppercase tracking-[0.28em] text-emerald-300">Payment architecture</p>
        <h2 className="mt-1 font-display text-2xl font-bold text-foreground">Multi-rail command center</h2>
        <p className="mt-1 max-w-2xl text-xs text-muted-foreground">
          One authority for Store, Memberships and Flex-League. Sandbox first; live money only after the
          owner types GO LIVE.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {PAYMENT_RAILS.map((rail) => {
            const enabled =
              rail === "hitpay" ? data.hitpayEnabled : rail === "whatsapp" ? data.whatsappEnabled : data.duitnowEnabled;
            return (
              <div key={rail} className="flex items-center justify-between gap-3 rounded-xl border border-border/80 bg-black/20 p-3">
                <div>
                  <p className="text-sm font-semibold text-foreground">{RAIL_LABEL[rail]}</p>
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
                    {enabled ? "Enabled" : "Disabled"}
                  </p>
                </div>
                <Switch
                  checked={enabled}
                  disabled={railMut.isPending}
                  aria-label={`Toggle ${RAIL_LABEL[rail]}`}
                  onCheckedChange={(next) => railMut.mutate({ rail, enabled: !!next })}
                />
              </div>
            );
          })}
        </div>
        <div className="mt-3 flex items-center gap-2 text-[11px] text-muted-foreground">
          <span className={`h-2 w-2 rounded-full ${data.mode === "live" ? "bg-emerald-400 animate-pulse" : "bg-amber-400"}`} />
          Active mode: <strong className={data.mode === "live" ? "text-emerald-300" : "text-amber-300"}>
            {data.mode === "live" ? "LIVE · real money" : "SANDBOX · test money"}
          </strong>
        </div>
      </header>

      <div className="rounded-2xl border border-border bg-card p-4">
        <h3 className="font-display text-lg font-semibold text-foreground">Domain flexibility</h3>
        <p className="mt-1 text-xs text-muted-foreground">A rail must be enabled globally and for this channel.</p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[520px] border-separate border-spacing-0 text-left text-xs">
            <thead>
              <tr className="text-[10px] uppercase tracking-wider text-muted-foreground">
                <th className="pb-2 pr-3">Channel</th>
                {PAYMENT_RAILS.map((rail) => (
                  <th key={rail} className="pb-2 px-2 text-center">{RAIL_LABEL[rail]}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {PAYMENT_DOMAINS.map((domain) => (
                <tr key={domain} className="border-t border-border/60">
                  <td className="py-3 pr-3 font-medium text-foreground">{DOMAIN_LABEL[domain]}</td>
                  {PAYMENT_RAILS.map((rail) => {
                    const enabled = data.domainRules[domain]?.[rail] === true;
                    return (
                      <td key={rail} className="px-2 py-3 text-center">
                        <Switch
                          checked={enabled}
                          disabled={domainMut.isPending}
                          aria-label={`${DOMAIN_LABEL[domain]} ${RAIL_LABEL[rail]}`}
                          onCheckedChange={(next) => domainMut.mutate({ domain, rail, enabled: !!next })}
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <HitpaySettingsPanel />

      <div className="rounded-2xl border border-border bg-card p-4">
        <h3 className="font-display text-lg font-semibold text-foreground">WhatsApp & DuitNow</h3>
        <p className="mt-1 text-xs text-muted-foreground">
          The WhatsApp rail opens a prefilled order message; it never marks an order paid. DuitNow receipts
          still require admin approval.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-xs text-muted-foreground">
            WhatsApp number (E.164)
            <Input className="mt-1 min-h-11" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} placeholder="+60179242617" />
          </label>
          <label className="text-xs text-muted-foreground">
            DuitNow account name
            <Input className="mt-1 min-h-11" value={accountName} onChange={(e) => setAccountName(e.target.value)} placeholder="ILWIR SPORTS SDN BHD" />
          </label>
          <label className="text-xs text-muted-foreground">
            DuitNow account / ID
            <Input className="mt-1 min-h-11" value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} placeholder="Account or DuitNow ID" />
          </label>
          <label className="text-xs text-muted-foreground">
            QR image URL
            <Input className="mt-1 min-h-11" value={qrUrl} onChange={(e) => setQrUrl(e.target.value)} placeholder="https://…/duitnow-qr.png" />
          </label>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button className="min-h-11" disabled={contactMut.isPending} onClick={() => contactMut.mutate()}>
            {contactMut.isPending ? "Saving…" : "Save contact settings"}
          </Button>
          {whatsapp.trim() && (
            <a
              className="text-xs text-emerald-300 underline-offset-4 hover:underline"
              href={`https://wa.me/${whatsapp.replace(/[^\d]/g, "")}`}
              target="_blank"
              rel="noreferrer"
            >
              Test WhatsApp link
            </a>
          )}
          {qrUrl.trim() && (
            <img src={qrUrl} alt="DuitNow QR preview" className="h-20 w-20 rounded-lg border border-border bg-white object-contain p-1" />
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-card p-4">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-display text-lg font-semibold text-foreground">Live payment stream</h3>
          <Button variant="outline" className="min-h-9 px-3 text-xs" onClick={() => audit.refetch()}>
            Refresh
          </Button>
        </div>
        {audit.isError ? (
          <p className="mt-3 text-sm text-rose-300">The audit stream could not be loaded.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[620px] text-left text-xs">
              <thead className="text-[10px] uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="pb-2">Time</th>
                  <th className="pb-2">Action</th>
                  <th className="pb-2">Status</th>
                  <th className="pb-2">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {(audit.data?.audit ?? []).map((row) => (
                  <tr key={row.id}>
                    <td className="py-2 text-muted-foreground">{new Date(row.created_at).toLocaleString("en-MY")}</td>
                    <td className="py-2 text-foreground">{row.action}</td>
                    <td className="py-2 text-muted-foreground">{row.new_status ?? "—"}</td>
                    <td className="py-2 text-muted-foreground">{row.reason ?? "—"}</td>
                  </tr>
                ))}
                {(audit.data?.adminAudit ?? []).map((row) => (
                  <tr key={`admin-${row.id}`}>
                    <td className="py-2 text-muted-foreground">{new Date(row.created_at).toLocaleString("en-MY")}</td>
                    <td className="py-2 text-foreground">{row.action}</td>
                    <td className="py-2 text-muted-foreground">
                      {String((row.metadata as any)?.enabled === true ? "enabled" : (row.metadata as any)?.enabled === false ? "disabled" : "updated")}
                    </td>
                    <td className="py-2 text-muted-foreground">{row.resource_id ?? "—"}</td>
                  </tr>
                ))}
                {(audit.data?.hooks ?? []).map((row) => (
                  <tr key={`hook-${row.id}`}>
                    <td className="py-2 text-muted-foreground">{new Date(row.created_at).toLocaleString("en-MY")}</td>
                    <td className="py-2 text-foreground">{row.event_type ?? "webhook"}</td>
                    <td className={`py-2 ${row.signature_valid ? "text-emerald-300" : "text-rose-300"}`}>
                      {row.signature_valid ? "signature ok" : "signature refused"} · HTTP {row.http_status ?? "n/a"}
                    </td>
                    <td className="py-2 text-muted-foreground">{row.provider ?? "hitpay"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
