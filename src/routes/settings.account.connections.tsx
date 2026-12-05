import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getMyAssistantStatus } from "@/lib/mcp-connection.functions";
import { describeAssistantStatus } from "@/lib/assistant-status";
import { AssistantReconnectSteps } from "@/components/settings/AssistantReconnectSteps";
import { createFileRoute, Link } from "@tanstack/react-router";
import { requireAuthClient } from "@/lib/require-auth-client";
import { ArrowLeft, Link2, Loader2, Check, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { toast } from "sonner";
import { useI18n } from "@/lib/i18n";
import { useUserId } from "@/hooks/use-user-id";
import { BackButton } from "@/components/navigation/BackButton";

export const Route = createFileRoute("/settings/account/connections")({
  beforeLoad: () => requireAuthClient(),
  head: () => ({ meta: [{ title: "Connected accounts · Settings — ILWIR" }] }),
  component: ConnectionsPage,
});

type Identity = { id: string; provider: string; identity_data?: any; created_at?: string };

const MCP_GUIDE_GROUPS = [
  {
    role: "Player",
    tools: [
      ["get_session_reviews", "Read reviews that their authors chose to make public."],
      ["share_article", "Get a public, published article link and its share-card details."],
    ],
    prompt: "Show me the public reviews for this session and share a published ILWIR article.",
  },
  {
    role: "Host",
    tools: [
      ["host_request_reviews", "Invite eligible attendees of a session you host to leave honest feedback."],
    ],
    note: "Only QR-attended players without a review are eligible. Notification preferences apply, with a maximum of two reminders per player.",
    prompt: "Send one review reminder to eligible attendees of the session I hosted yesterday.",
  },
  {
    role: "Staff",
    tools: [
      ["admin_reviews_moderate", "List, hide, or restore session reviews with a reason."],
      ["admin_article_comments_moderate", "Hide or restore an article comment with a reason."],
    ],
    note: "These actions are available only when the server confirms staff access, and each change uses the audited moderation authority.",
    prompt: "List the reports for this session and hide the review that breaks our conduct rules, recording why.",
  },
  {
    role: "Admin",
    tools: [
      ["admin_user_action", "Suspend, unsuspend, or classify a member. Granting or revoking roles needs super admin."],
      ["admin_membership_action", "View, grant, revoke, or reset a test membership."],
      ["admin_payments_action", "Payment actions. Each change is previewed and confirmed before it applies."],
      ["admin_feature_flags", "Read and change feature flags."],
    ],
    note: "These tools check for the admin role on every call. Staff-only roles cannot run them, and the server confirms your exact role each time.",
    prompt: "Check payment health, then list the feature flags that are on before I change anything.",
  },
] as const;

function ConnectionsPage() {
  const { t } = useI18n();
  const [identities, setIdentities] = useState<Identity[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function refresh() {
    const { data } = await supabase.auth.getUserIdentities();
    setIdentities((data?.identities as Identity[]) ?? []);
  }

  useEffect(() => {
    refresh();
  }, []);

  async function connectGoogle() {
    setBusy("google");
    try {
      // The broker signs in (it cannot link identities). Supabase auto-links
      // Google only when its email matches this account. Tokens must land on
      // /auth/callback, which installs them and returns here.
      const res = await lovable.auth.signInWithOAuth("google", {
        redirect_uri: `${window.location.origin}/auth/callback?next=${encodeURIComponent("/settings/account/connections")}`,
      });
      if ((res as any).error) toast.error(t("sa.conn.googleError"));
    } finally {
      setBusy(null);
    }
  }

  async function unlink(identity: Identity) {
    if (!identities || identities.length <= 1) {
      toast.error(t("sa.conn.lastMethodError"));
      return;
    }
    if (!confirm(t("sa.conn.confirmUnlink", { provider: identity.provider }))) return;
    setBusy(identity.id);
    const { error } = await supabase.auth.unlinkIdentity(identity as any);
    setBusy(null);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(t("sa.conn.unlinked", { provider: identity.provider }));
    refresh();
  }

  const has = (p: string) => identities?.some((i) => i.provider === p);

  return (
    <div className="relative min-h-dvh bg-background pb-24">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[36vh]"
        style={{
          background:
            "radial-gradient(60% 60% at 50% 0%, oklch(0.42 0.12 160 / 0.28), transparent 70%)",
        }}
      />
      <header className="relative z-10 flex items-center gap-3 px-5 pt-5">
        <BackButton fallbackTo="/profile" />
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-glow">
            {t("sa.conn.signInMethods")}
          </p>
          <h1 className="font-display text-2xl font-bold text-pearl">{t("sa.conn.title")}</h1>
        </div>
      </header>

      <main className="relative z-10 mt-4 space-y-3 px-5">
        {identities === null ? (
          <div className="grid place-items-center py-12 text-mist">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        ) : (
          <>
            <ProviderRow
              name="Google"
              connected={!!has("google")}
              helper={has("google") ? undefined : t("settings.connections.googleAutoLink")}
              busy={busy === "google"}
              onConnect={connectGoogle}
              onDisconnect={() => {
                const id = identities.find((i) => i.provider === "google");
                if (id) unlink(id);
              }}
            />
            <ProviderRow
              name={t("sa.conn.emailPassword")}
              connected={!!has("email")}
              busy={false}
              onConnect={() => toast(t("sa.conn.emailAlready"))}
              onDisconnect={() => {
                const id = identities.find((i) => i.provider === "email");
                if (id) unlink(id);
              }}
            />
            <p className="px-2 pt-2 text-[11px] text-mist">
              {t("sa.conn.keepOne")}
            </p>
            {/* AI assistants are deliberately a separate section: unlinking a
                sign-in provider is not the same act as disconnecting Claude or
                ChatGPT, and merging them would imply it is. */}
            <AssistantSection />
          </>
        )}
      </main>
    </div>
  );
}

function AssistantSection() {
  const { t } = useI18n();
  // 026 T046: the key carries the actor. Without it a second account in the
  // same tab is served the first account's connection badge until the
  // refetch lands — the content was always server-scoped, the badge was not.
  const userId = useUserId();
  const { data, isLoading } = useQuery({
    queryKey: ["mcp", "assistant-status", userId],
    queryFn: () => getMyAssistantStatus(),
    enabled: !!userId,
    retry: false,
    staleTime: 60_000,
  });

  const d = describeAssistantStatus(data, isLoading);

  const badgeClass =
    d.tone === "connected"
      ? "border-emerald-400/40 bg-emerald-400/10 text-emerald-200"
      : d.tone === "expired"
        ? "border-amber-400/40 bg-amber-400/10 text-amber-200"
        : "border-border text-mist";

  return (
    <section className="mt-8">
      <h2 className="px-2 text-[10px] font-semibold uppercase tracking-[0.3em] text-mist">
        {t("sa.assistants.title")}
      </h2>
      <div className="mt-2 rounded-2xl border border-border bg-card/60 p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-pearl">ChatGPT &amp; Claude</p>
            <p className="mt-0.5 text-xs text-mist">{t(d.label, d.values)}</p>
            {d.detail ? <p className="mt-0.5 text-xs text-mist/80">{t(d.detail, d.values)}</p> : null}
          </div>
          <span
            className={`shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider ${badgeClass}`}
          >
            {d.badge === "…" ? d.badge : t(d.badge)}
          </span>
        </div>
        {d.tone === "expired" ? <AssistantReconnectSteps /> : null}
        <Link
          to="/connect"
          className="mt-3 inline-flex w-full items-center justify-center rounded-xl border border-emerald-400/30 bg-emerald-400/10 px-3 py-2.5 text-xs font-semibold text-emerald-100"
        >
          {d.tone === "connected"
            ? t("sa.assistants.manage")
            : d.tone === "expired"
              ? t("sa.assistants.reconnectGuide")
              : t("sa.assistants.setup")}
        </Link>
      </div>
      <McpConnectorGuide />
    </section>
  );
}

function McpConnectorGuide() {
  const { t } = useI18n();
  return (
    <section aria-labelledby="ilwir-mcp-guide-title" className="mt-4 rounded-2xl border border-emerald-300/15 bg-card/40 p-4 sm:p-5">
      <div className="max-w-2xl">
        <p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-emerald-200/75">
          {t("sa.mcp.connector")}
        </p>
        <h3 id="ilwir-mcp-guide-title" className="mt-1 font-display text-lg font-bold text-pearl">
          {t("sa.mcp.title")}
        </h3>
        <p className="mt-1 text-sm leading-relaxed text-mist">
          {t("sa.mcp.intro")}
        </p>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {MCP_GUIDE_GROUPS.map((group) => {
          const { role, tools, prompt } = group;
          const roleKey = role.toLowerCase();
          const roleLabel = t(`sa.mcp.role.${roleKey}`);
          const note = "note" in group ? t(`sa.mcp.note.${roleKey}`) : null;
          return (
            <article key={role} aria-labelledby={`mcp-guide-${role.toLowerCase()}-title`} className="min-w-0 rounded-xl border border-border/80 bg-background/40 p-4">
              <h4 id={`mcp-guide-${role.toLowerCase()}-title`} className="font-semibold text-pearl">
                {roleLabel}
              </h4>
              <ul className="mt-2 space-y-2 text-xs leading-relaxed text-mist">
                {tools.map(([name]) => (
                  <li key={name}>
                    <code className="break-all text-emerald-100">{name}</code>
                    <span className="block">{t(`sa.mcp.tool.${name}`)}</span>
                  </li>
                ))}
              </ul>
              {note ? <p className="mt-3 text-xs leading-relaxed text-mist">{note}</p> : null}
              <p className="mt-3 rounded-lg border border-white/5 bg-white/[0.03] p-3 text-xs leading-relaxed text-pearl/90">
                <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-mist">
                  {t("sa.mcp.exampleFor", { role: roleLabel })}
                </span>
                “{t(`sa.mcp.prompt.${roleKey}`)}”
              </p>
            </article>
          );
        })}
      </div>
    </section>
  );
}

function ProviderRow({
  name,
  connected,
  helper,
  busy,
  onConnect,
  onDisconnect,
}: {
  name: string;
  connected: boolean;
  helper?: string;
  busy: boolean;
  onConnect: () => void;
  onDisconnect: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card/50 px-5 py-4">
      <div className="flex min-w-0 items-center gap-3">
        <Link2 className="h-4 w-4 text-emerald-glow" />
        <div className="min-w-0">
          <p className="truncate font-display text-sm text-pearl">{name}</p>
          <p
            className={`mt-0.5 flex items-center gap-1 text-[11px] ${
              connected ? "text-emerald-300" : "text-mist"
            }`}
          >
            {connected ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />}
            {connected ? t("sa.conn.connected") : t("sa.conn.notConnected")}
          </p>
          {helper && <p className="mt-1 text-[11px] leading-snug text-mist">{helper}</p>}
        </div>
      </div>
      {connected ? (
        <button
          type="button"
          onClick={onDisconnect}
          disabled={busy}
          className="rounded-full border border-rose-500/30 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.15em] text-rose-300 active:scale-[0.97] disabled:opacity-50"
        >
          {t("sa.conn.unlink")}
        </button>
      ) : (
        <button
          type="button"
          onClick={onConnect}
          disabled={busy}
          className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.15em] text-emerald-100 active:scale-[0.97] disabled:opacity-50"
        >
          {busy ? "…" : t("sa.conn.connect")}
        </button>
      )}
    </div>
  );
}
