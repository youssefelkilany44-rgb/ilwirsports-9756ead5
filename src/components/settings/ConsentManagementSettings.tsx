/**
 * ConsentManagementSettings
 *
 * Premium consent vault inside Settings. Shows the user:
 *  - the current published version of each legal doc (Terms, Privacy, Guidelines)
 *  - the version they accepted, and when
 *  - whether an update is pending re-acceptance
 *
 * Lets them re-accept updated versions in place with audit context captured
 * (IP, region, language, device), mirroring LegalConsentGate's contract.
 */
import { useCallback, useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { CheckCircle2, FileText, ScrollText, ShieldCheck, Sparkles, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useUserId } from "@/hooks/use-user-id";
import {
  COMPANY,
  CURRENT_GUIDELINES_VERSION,
  CURRENT_PRIVACY_VERSION,
  CURRENT_TERMS_VERSION,
} from "@/lib/legal-versions";
import { useI18n } from "@/lib/i18n";
import { track } from "@/lib/analytics";
import { toast } from "sonner";

type Row = {
  terms_version_accepted: string | null;
  privacy_version_accepted: string | null;
  guidelines_version_accepted: string | null;
  terms_accepted_at: string | null;
  privacy_accepted_at: string | null;
  guidelines_accepted_at: string | null;
};

type DocKey = "terms" | "privacy" | "guidelines";

const DOCS: Array<{
  key: DocKey;
  to: "/terms" | "/privacy" | "/guidelines";
  current: string;
  icon: React.ComponentType<{ className?: string }>;
  titleKey: string;
}> = [
  { key: "terms", to: "/terms", current: CURRENT_TERMS_VERSION, icon: FileText, titleKey: "settings.row.terms" },
  { key: "privacy", to: "/privacy", current: CURRENT_PRIVACY_VERSION, icon: ShieldCheck, titleKey: "settings.row.privacyPolicy" },
  { key: "guidelines", to: "/guidelines", current: CURRENT_GUIDELINES_VERSION, icon: Users, titleKey: "settings.row.guidelines" },
];

async function collectAuditContext() {
  let ip: string | null = null;
  try {
    const ctrl = new AbortController();
    const tm = setTimeout(() => ctrl.abort(), 2500);
    const res = await fetch("https://api.ipify.org?format=json", { signal: ctrl.signal });
    clearTimeout(tm);
    if (res.ok) ip = ((await res.json()) as { ip?: string }).ip ?? null;
  } catch { /* opportunistic */ }
  const region = typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : null;
  const language = typeof navigator !== "undefined" ? navigator.language : null;
  const device = typeof navigator !== "undefined"
    ? `${navigator.platform ?? ""} · ${navigator.userAgent ?? ""}`.slice(0, 240)
    : null;
  return { ip, region, language, device };
}

export function ConsentManagementSettings() {
  const { t, locale } = useI18n();
  const [userId, setUserId] = useState<string | null>(null);
  const [row, setRow] = useState<Row | null>(null);
  const [busy, setBusy] = useState<DocKey | "all" | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setUserId(data.session?.user.id ?? null));
  }, []);

  const refresh = useCallback(async () => {
    if (!userId) return;
    const { data } = await supabase
      .from("profiles_private")
      .select(
        "terms_version_accepted, privacy_version_accepted, guidelines_version_accepted, terms_accepted_at, privacy_accepted_at, guidelines_accepted_at",
      )
      .eq("id", userId)
      .maybeSingle();
    if (data) setRow(data as Row);
  }, [userId]);

  useEffect(() => { void refresh(); }, [refresh]);

  async function accept(keys: DocKey[]) {
    if (!userId || keys.length === 0) return;
    setBusy(keys.length === 1 ? keys[0] : "all");
    const now = new Date().toISOString();
    const ctx = await collectAuditContext();
    const patch: Record<string, string | null> = {
      legal_accepted_ip: ctx.ip,
      legal_accepted_region: ctx.region,
      legal_accepted_language: ctx.language ?? locale,
      legal_accepted_device: ctx.device,
    };
    if (keys.includes("terms")) {
      patch.terms_version_accepted = CURRENT_TERMS_VERSION;
      patch.terms_accepted_at = now;
    }
    if (keys.includes("privacy")) {
      patch.privacy_version_accepted = CURRENT_PRIVACY_VERSION;
      patch.privacy_accepted_at = now;
    }
    if (keys.includes("guidelines")) {
      patch.guidelines_version_accepted = CURRENT_GUIDELINES_VERSION;
      patch.guidelines_accepted_at = now;
    }
    const { error } = await supabase
      .from("profiles_private")
      .update(patch as never)
      .eq("id", userId);
    setBusy(null);
    if (error) {
      toast.error(t("consent.acceptFailed"));
      track("legal.consent_accept_failed", { surface: "settings", message: error.message });
      return;
    }
    track("legal.consent_accepted", {
      surface: "settings",
      terms_to: keys.includes("terms") ? CURRENT_TERMS_VERSION : null,
      privacy_to: keys.includes("privacy") ? CURRENT_PRIVACY_VERSION : null,
      guidelines_to: keys.includes("guidelines") ? CURRENT_GUIDELINES_VERSION : null,
    });
    toast.success(t("consent.accepted_toast"));
    await refresh();
  }

  function acceptedFor(key: DocKey): string | null {
    if (!row) return null;
    return key === "terms" ? row.terms_version_accepted
      : key === "privacy" ? row.privacy_version_accepted
      : row.guidelines_version_accepted;
  }
  function acceptedAtFor(key: DocKey): string | null {
    if (!row) return null;
    return key === "terms" ? row.terms_accepted_at
      : key === "privacy" ? row.privacy_accepted_at
      : row.guidelines_accepted_at;
  }

  const pendingKeys: DocKey[] = DOCS
    .filter((d) => acceptedFor(d.key) !== d.current)
    .map((d) => d.key);

  return (
    <section className="mt-4 rounded-3xl border border-border bg-card/60 p-5 backdrop-blur-xl">
      <header className="flex items-center gap-2">
        <ScrollText className="h-4 w-4 text-gold" />
        <h2 className="font-display text-sm font-bold text-pearl">
          {t("consent.title")}
        </h2>
      </header>
      <p className="mt-2 text-[11px] text-mist">{t("consent.subtitle")}</p>

      <ul className="mt-4 space-y-2">
        {DOCS.map((d) => {
          const Icon = d.icon;
          const accepted = acceptedFor(d.key);
          const acceptedAt = acceptedAtFor(d.key);
          const upToDate = accepted === d.current;
          const isBusy = busy === d.key || busy === "all";
          return (
            <li
              key={d.key}
              className={[
                "rounded-2xl border px-4 py-3",
                upToDate
                  ? "border-border bg-card/40"
                  : "border-gold/30 bg-gold/5",
              ].join(" ")}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <Icon className="mt-0.5 h-4 w-4 text-emerald-glow" />
                  <div>
                    <p className="text-sm text-pearl">{t(d.titleKey)}</p>
                    <p className="mt-0.5 text-[11px] text-mist">
                      {t("consent.current")}: <span className="text-pearl">v{d.current}</span>
                    </p>
                    <p className="text-[11px] text-mist">
                      {t("consent.accepted")}:{" "}
                      <span className="text-pearl">
                        {accepted ? `v${accepted}` : "—"}
                      </span>
                      {acceptedAt && (
                        <span className="ml-1 text-mist/70">
                          · {new Date(acceptedAt).toLocaleDateString(locale)}
                        </span>
                      )}
                    </p>
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1.5">
                  {upToDate ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-core/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-glow">
                      <CheckCircle2 className="h-3 w-3" />
                      {t("consent.upToDate")}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-gold/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.2em] text-gold">
                      <Sparkles className="h-3 w-3" />
                      {t("consent.updateAvailable")}
                    </span>
                  )}
                  <Link
                    to={d.to}
                    onClick={() => track("legal.doc_opened", { doc: d.key, surface: "settings" })}
                    className="text-[10px] font-bold uppercase tracking-[0.2em] text-mist hover:text-pearl"
                  >
                    {t("consent.read")}
                  </Link>
                  {!upToDate && (
                    <button
                      type="button"
                      onClick={() => accept([d.key])}
                      disabled={isBusy}
                      className="rounded-full bg-gradient-to-r from-emerald-core to-emerald-glow px-3 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-background disabled:opacity-60"
                    >
                      {isBusy ? t("consent.saving") : t("consent.reaccept")}
                    </button>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      {pendingKeys.length > 1 && (
        <button
          type="button"
          onClick={() => accept(pendingKeys)}
          disabled={busy !== null}
          className="mt-4 flex w-full items-center justify-center rounded-full border border-emerald-core/40 bg-emerald-core/10 px-4 py-2.5 font-display text-xs font-bold uppercase tracking-[0.2em] text-emerald-glow hover:bg-emerald-core/20 disabled:opacity-60"
        >
          {busy === "all" ? t("consent.saving") : t("consent.reacceptAll")}
        </button>
      )}

      <p className="mt-4 text-center text-[10px] uppercase tracking-[0.25em] text-mist/80">
        {COMPANY.ownership}
      </p>
    </section>
  );
}
