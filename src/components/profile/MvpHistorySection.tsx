import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import {
  Crown,
  Shield,
  Flame,
  HandHeart,
  TrendingUp,
  Users,
  Loader2,
  ShieldAlert,
} from "lucide-react";
import { getUserMvpHistory, type MvpCategory } from "@/lib/mvp.functions";
import { getFriendlyDataError } from "@/lib/data-errors";
import { useI18n } from "@/lib/i18n";

const META: Record<MvpCategory, { label: string; icon: any; tone: string }> = {
  mvp: { label: "Session MVP", icon: Crown, tone: "text-gold border-gold/50 bg-gold/10" },
  leadership: {
    label: "Leadership",
    icon: Shield,
    tone: "text-emerald-glow border-emerald-core/50 bg-emerald-core/10",
  },
  workrate: {
    label: "Workrate",
    icon: Flame,
    tone: "text-rose-200 border-rose-400/40 bg-rose-400/10",
  },
  respect: {
    label: "Respect",
    icon: HandHeart,
    tone: "text-sky-200 border-sky-400/40 bg-sky-400/10",
  },
  most_improved: {
    label: "Most Improved",
    icon: TrendingUp,
    tone: "text-violet-200 border-violet-400/40 bg-violet-400/10",
  },
  brotherhood: {
    label: "Brotherhood",
    icon: Users,
    tone: "text-emerald-glow border-emerald-glow/40 bg-emerald-glow/10",
  },
};

function fmtDate(iso?: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export function MvpHistorySection({ userId }: { userId: string | null | undefined }) {
  const { t } = useI18n();
  const fn = useServerFn(getUserMvpHistory);
  const { data, isLoading, error, refetch, isRefetching } = useQuery({
    queryKey: ["mvp-history", userId],
    queryFn: () => fn({ data: { user_id: userId as string } }),
    enabled: !!userId,
    staleTime: 60_000,
    retry: (failureCount, e) =>
      getFriendlyDataError(e).code === "PERMISSION_DENIED" ? false : failureCount < 2,
  });

  const awards = data?.awards ?? [];
  const friendly = error ? getFriendlyDataError(error) : null;

  return (
    <section className="mx-5 mt-6">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="font-display text-lg font-bold text-pearl">{t("profile.section.mvpHistory")}</h2>
        <span className="text-[10px] uppercase tracking-[0.22em] text-mist">
          {t("profile.stats.awards", { count: awards.length })}
        </span>
      </div>
      <div className="rounded-3xl border border-border bg-[var(--surface-glass)] p-4 backdrop-blur-xl shadow-depth-1">
        {isLoading ? (
          <div className="grid place-items-center py-8 text-mist">
            <Loader2 className="h-4 w-4 animate-spin" />
          </div>
        ) : friendly ? (
          <div
            role="alert"
            data-testid="mvp-history-error"
            data-error-code={friendly.code}
            className="grid place-items-center gap-2 py-6 text-center"
          >
            <ShieldAlert className="h-6 w-6 text-rose-300/70" />
            <p className="text-sm text-pearl">{friendly.userMessage}</p>
            <button
              onClick={() => refetch()}
              disabled={isRefetching}
              className="mt-1 rounded-full border border-border bg-onyx px-3 py-1 text-xs text-mist hover:text-pearl disabled:opacity-50"
            >
              {isRefetching ? t("profile.status.retrying") : t("profile.action.tryAgain")}
            </button>
          </div>
        ) : awards.length === 0 ? (
          <div className="grid place-items-center py-6 text-center">
            <Crown className="mb-2 h-6 w-6 text-gold/40" />
            <p className="text-sm text-pearl">{t("profile.mvp.noAwards")}</p>
            <p className="mt-1 text-xs text-mist">
              {t("profile.mvp.emptyBody")}
            </p>
            <Link
              to="/sessions"
              onClick={() => {
                try {
                  import("@/lib/analytics").then(({ track }) =>
                    track("mvp_empty_cta_click", {
                      surface: "profile_mvp_history",
                      target: "sessions",
                    }),
                  );
                } catch {}
              }}
              className="mt-3 inline-flex rounded-full bg-gradient-emerald px-4 py-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-primary-foreground"
            >
              {t("profile.mvp.findSession")}
            </Link>
          </div>
        ) : (
          <ul className="divide-y divide-border/60">
            {awards.map((a: any) => {
              const m = META[a.category as MvpCategory];
              const Icon = m.icon;
              return (
                <li key={a.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                  <div
                    className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl border ${m.tone}`}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2">
                      <p className="truncate font-display text-sm font-bold text-pearl">
                        {m.label}
                      </p>
                      {a.ai_suggested && (
                        <span className="rounded-full border border-emerald-core/40 bg-emerald-core/10 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.18em] text-emerald-glow">
                          {t("profile.mvp.aiPick")}
                        </span>
                      )}
                    </div>
                    <Link
                      to="/sessions/$sessionId"
                      params={{ sessionId: a.session_id }}
                      className="text-[11px] text-mist underline-offset-2 hover:underline"
                    >
                      {a.session?.title ?? "Session"} ·{" "}
                      {fmtDate(a.session?.start_at ?? a.created_at)}
                    </Link>
                    {a.reason && (
                      <p className="mt-1 text-xs leading-relaxed text-pearl/80">"{a.reason}"</p>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
