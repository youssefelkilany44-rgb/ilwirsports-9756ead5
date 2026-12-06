import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link2, RefreshCw, CheckCircle2, XCircle, Copy, Check } from "lucide-react";
import { toast } from "sonner";
import { getMcpConnectionStatus, type McpConnectionStatus } from "@/lib/mcp-connect.functions";
import { copyTextWithFallback } from "@/lib/clipboard";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import { MCP_SERVER_URL } from "@/lib/mcp-url";
import { validateAskSearch } from "@/lib/ask-ilwir/deep-link";

const STATUS_CACHE_KEY = "ilwir.mcpConnectionStatus.v1";
type CachedStatus = { data: McpConnectionStatus | null; error: boolean; at: number };
function readCachedStatus(): CachedStatus | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STATUS_CACHE_KEY);
    return raw ? (JSON.parse(raw) as CachedStatus) : null;
  } catch {
    return null;
  }
}
function writeCachedStatus(v: CachedStatus) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STATUS_CACHE_KEY, JSON.stringify(v));
  } catch {
    /* ignore */
  }
}

export const Route = createFileRoute("/ask-ilwir")({
  head: () => ({
    meta: [
      { title: "Ask ILWIR — Your Premium Player Assistant" },
      {
        name: "description",
        content:
          "Ask ILWIR finds the session, shows the venue, remembers your QR check-in, and keeps you match-day ready. Connected to your real ILWIR account.",
      },
      { property: "og:title", content: "Ask ILWIR — Your Premium Player Assistant" },
      { property: "og:description", content: "Find the session. Show up ready. Earn it." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  // 026 T038: `?chat=open` opens the pill's sheet on a cold load; the pill
  // reads the same string. `?setup=assistant` scrolls the setup block into
  // view. Unknown values are dropped, never an error — this page is public.
  validateSearch: validateAskSearch,
  component: AskIlwirPage,
});

function buildCapabilities(t: (key: string) => string): ReadonlyArray<{
  group: string;
  items: ReadonlyArray<{ q: string; note: string }>;
}> {
  return [1, 2, 3].map((g) => ({
    group: t(`askl.caps.g${g}`),
    items: [1, 2, 3, 4].map((i) => ({
      q: t(`askl.caps.g${g}i${i}.q`),
      note: t(`askl.caps.g${g}i${i}.note`),
    })),
  }));
}

function buildCanvaCarousel(t: (key: string) => string): ReadonlyArray<{
  slide: number;
  headline: string;
  body: string;
  cta: string;
}> {
  return [1, 2, 3, 4, 5, 6].map((n) => ({
    slide: n,
    headline: t(`askl.canva.s${n}.headline`),
    body: t(`askl.canva.s${n}.body`),
    cta: n === 6 ? t("askl.canva.tryIt") : t("askl.canva.swipe"),
  }));
}

function buildUgcScripts(t: (key: string) => string): ReadonlyArray<{
  id: string;
  title: string;
  hook: string;
  beats: ReadonlyArray<string>;
  cta: string;
}> {
  const opens = [
    t("askl.ugc.open"),
    t("askl.ugc.open"),
    t("askl.ugc.u3.b1"),
    t("askl.ugc.open"),
    t("askl.ugc.u5.b1"),
  ];
  return [1, 2, 3, 4, 5].map((n) => ({
    id: `ugc-${n}`,
    title: t(`askl.ugc.u${n}.title`),
    hook: t(`askl.ugc.u${n}.hook`),
    beats: [opens[n - 1], t(`askl.ugc.u${n}.b2`), t(`askl.ugc.u${n}.b3`), t(`askl.ugc.u${n}.b4`)],
    cta: t(`askl.ugc.u${n}.cta`),
  }));
}

const PILLAR_KEYS = ["iman", "leadership", "workrate", "ikhlas", "respect"] as const;

function AskIlwirPage() {
  const { t } = useI18n();
  const search = Route.useSearch();
  const capabilities = buildCapabilities(t);
  const canvaCarousel = buildCanvaCarousel(t);
  const ugcScripts = buildUgcScripts(t);
  useEffect(() => {
    if (search.setup !== "assistant") return;
    const el = document.getElementById("assistant-setup");
    el?.scrollIntoView?.({ block: "center", behavior: "smooth" });
    el?.focus?.();
  }, [search.setup]);
  return (
    <main className="min-h-dvh bg-background pb-24 text-pearl">
      <section className="relative overflow-hidden px-5 pt-10 pb-8">
        <div className="mx-auto max-w-3xl">
          <p className="text-[10px] font-semibold uppercase tracking-[0.35em] text-emerald-glow">
            Ask ILWIR
          </p>
          <h1 className="mt-2 font-display text-4xl font-bold leading-tight md:text-5xl">
            {t("askl.hero.h1")}
          </h1>
          <p className="mt-4 max-w-2xl text-base text-pearl/75">{t("askl.hero.sub")}</p>
          <div className="mt-5 flex flex-wrap gap-2">
            {PILLAR_KEYS.map((p) => (
              <span
                key={p}
                className="rounded-full border border-emerald-glow/30 bg-emerald-glow/5 px-3 py-1 text-xs font-semibold text-emerald-glow"
              >
                {t(`askl.pillar.${p}`)}
              </span>
            ))}
          </div>
          <div className="mt-6 flex flex-col items-stretch gap-3 sm:flex-row sm:flex-wrap sm:items-center">
            <Link
              to="/connect"
              className="inline-flex items-center justify-center gap-2 rounded-full border border-emerald-glow/40 bg-emerald-glow/10 px-4 py-2 text-sm font-semibold text-emerald-glow transition hover:bg-emerald-glow/15"
            >
              <Link2 className="h-4 w-4" /> {t("askl.hero.connect")}
            </Link>
            <AskIlwirConnectionShell>
              <CopyMcpUrlButton />
              <ConnectionStatusBadge />
            </AskIlwirConnectionShell>
          </div>
        </div>
      </section>

      <section aria-labelledby="companion" className="mx-auto max-w-3xl px-5 pb-2">
        <h2 id="companion" className="font-display text-xl font-bold">
          {t("askl.teammate.heading")}
        </h2>
        <ol className="mt-3 grid gap-3 sm:grid-cols-2">
          {[1, 2, 3, 4, 5, 6, 7, 8, 9]
            .map((n) => [t(`askl.teammate.${n}.title`), t(`askl.teammate.${n}.body`)] as const)
            .map(([title, body]) => (
              <li key={title} className="rounded-2xl border border-pearl/10 bg-pearl/[0.02] p-4">
                <p className="font-semibold text-pearl">{title}</p>
                <p className="mt-1 text-sm text-pearl/70">{body}</p>
              </li>
            ))}
        </ol>
      </section>

      <section aria-labelledby="capabilities" className="mx-auto max-w-3xl px-5">
        <h2 id="capabilities" className="font-display text-xl font-bold">
          {t("askl.caps.heading")}
        </h2>
        <p className="mt-1 text-sm text-pearl/60">{t("askl.caps.sub")}</p>
        <div className="mt-4 space-y-6">
          {capabilities.map((section) => (
            <div key={section.group}>
              <h3 className="text-xs font-semibold uppercase tracking-[0.25em] text-pearl/50">
                {section.group}
              </h3>
              <ul className="mt-3 grid gap-3 sm:grid-cols-2">
                {section.items.map((p) => (
                  <li key={p.q} className="rounded-2xl border border-pearl/10 bg-pearl/[0.02] p-4">
                    <p className="font-semibold text-pearl">“{p.q}”</p>
                    <p className="mt-1 text-sm text-pearl/70">{p.note}</p>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="canva" className="mx-auto mt-12 max-w-3xl px-5">
        <h2 id="canva" className="font-display text-xl font-bold">
          {t("askl.canva.heading")}
        </h2>
        <p className="mt-1 text-sm text-pearl/60">{t("askl.canva.sub")}</p>
        <ol className="mt-4 grid gap-3 sm:grid-cols-2">
          {canvaCarousel.map((s) => (
            <li
              key={s.slide}
              className="rounded-2xl border border-emerald-glow/15 bg-emerald-glow/[0.03] p-4"
            >
              <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-glow">
                {t("askl.canva.slideN", { n: s.slide })}
              </p>
              <p className="mt-1 font-display text-lg font-bold text-pearl">{s.headline}</p>
              <p className="mt-2 text-sm text-pearl/75">{s.body}</p>
              <p className="mt-2 text-xs font-semibold text-emerald-glow">{s.cta}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="ugc" className="mx-auto mt-12 max-w-3xl px-5">
        <h2 id="ugc" className="font-display text-xl font-bold">
          {t("askl.ugc.heading")}
        </h2>
        <p className="mt-1 text-sm text-pearl/60">{t("askl.ugc.sub")}</p>
        <div className="mt-4 space-y-4">
          {ugcScripts.map((u) => (
            <article key={u.id} className="rounded-2xl border border-pearl/10 bg-pearl/[0.02] p-5">
              <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-glow">
                {u.id.toUpperCase()}
              </p>
              <h3 className="mt-1 font-display text-lg font-bold text-pearl">{u.title}</h3>
              <p className="mt-2 text-sm italic text-pearl/75">
                {t("askl.ugc.hookLabel")} {u.hook}
              </p>
              <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm text-pearl/80">
                {u.beats.map((b, i) => (
                  <li key={i}>{b}</li>
                ))}
              </ol>
              <p className="mt-3 text-sm font-semibold text-emerald-glow">
                {t("askl.ugc.ctaLabel")} {u.cta}
              </p>
            </article>
          ))}
        </div>
      </section>

      <section className="mx-auto mt-10 max-w-3xl rounded-2xl border border-emerald-glow/20 bg-emerald-glow/[0.04] px-5 py-6">
        <h2 className="font-display text-lg font-bold">{t("askl.safe.heading")}</h2>
        <p className="mt-2 text-sm text-pearl/80">{t("askl.safe.body")}</p>
      </section>

      <footer className="mx-auto mt-8 max-w-3xl px-5 text-xs text-pearl">{t("askl.footer")}</footer>
    </main>
  );
}

function AskIlwirConnectionShell({ children }: { children: ReactNode }) {
  return (
    <div
      id="assistant-setup"
      tabIndex={-1}
      className="flex scroll-mt-24 flex-col items-stretch gap-2 outline-none sm:flex-row sm:items-center"
    >
      {children}
    </div>
  );
}

function ConnectionStatusBadge() {
  const { t } = useI18n();
  const [mounted, setMounted] = useState(false);
  const [cached, setCached] = useState<CachedStatus | null>(null);
  const { loading, isConfirmedAuthenticated } = useAuth();
  const fetchStatus = useServerFn(getMcpConnectionStatus);

  useEffect(() => {
    setMounted(true);
    setCached(readCachedStatus());
  }, []);

  const q = useQuery({
    queryKey: ["mcp-connection-status"],
    queryFn: () => fetchStatus({}),
    retry: 1,
    enabled: mounted && !loading && isConfirmedAuthenticated,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    refetchInterval: 60_000,
  });

  // Persist last successful status / error state across refreshes.
  useEffect(() => {
    if (!mounted) return;
    if (q.data) writeCachedStatus({ data: q.data, error: false, at: Date.now() });
    else if (q.isError)
      writeCachedStatus({ data: cached?.data ?? null, error: true, at: Date.now() });
  }, [mounted, q.data, q.isError]);

  const effective = q.data ?? cached?.data ?? null;
  const connected = mounted && effective?.connected === true;
  const isUnavailable = mounted && (q.isError || (!loading && !isConfirmedAuthenticated));
  const label =
    !mounted || loading || (q.isLoading && !effective)
      ? t("askl.status.checking")
      : !isConfirmedAuthenticated
        ? t("askl.status.signIn")
        : q.isError && !effective
          ? t("askl.status.unavailable")
          : connected
            ? (effective?.consents ?? 0) === 1
              ? t("askl.status.authorizedOne", { n: effective?.consents ?? 0 })
              : t("askl.status.authorizedMany", { n: effective?.consents ?? 0 })
            : t("askl.status.disconnected");
  const Icon = connected ? CheckCircle2 : XCircle;
  const tone = connected
    ? "border-emerald-glow/40 bg-emerald-glow/10 text-emerald-glow"
    : isUnavailable
      ? "border-rose-300/30 bg-rose-400/10 text-rose-100"
      : "border-pearl/20 bg-pearl/5 text-pearl/70";
  const canRetry = mounted && !loading && isConfirmedAuthenticated && !q.isFetching;

  async function retryStatus(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (!canRetry) return;
    const result = await q.refetch({ cancelRefetch: false });
    if (result.isError) {
      toast.error(t("askl.toast.failed"), {
        description: t("askl.toast.failedDesc"),
      });
    } else if (result.data?.connected) {
      toast.success(t("askl.toast.exists"));
    } else {
      toast.message(t("askl.toast.none"), {
        description: t("askl.toast.noneDesc"),
      });
    }
  }

  return (
    <div
      className={`inline-flex min-h-10 w-full items-center justify-between gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold transition hover:brightness-110 sm:w-auto ${tone}`}
    >
      <Link
        to="/connect"
        aria-label={t("askl.status.ariaConnect")}
        title={t("askl.status.ariaConnect")}
        className="flex min-w-0 flex-1 items-center gap-2"
      >
        <Icon className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">{label}</span>
      </Link>
      <button
        type="button"
        onClick={retryStatus}
        disabled={!canRetry}
        aria-label={t("askl.status.ariaRetry")}
        title={t("askl.status.ariaRetry")}
        className="ml-1 inline-flex h-6 w-6 items-center justify-center rounded-full border border-pearl/20 text-pearl/70 transition hover:bg-pearl/10 disabled:opacity-50"
      >
        <RefreshCw className={`h-3 w-3 ${mounted && q.isFetching ? "animate-spin" : ""}`} />
      </button>
    </div>
  );
}

function CopyMcpUrlButton() {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);
  const attemptsRef = useRef(0);
  const url = MCP_SERVER_URL;

  async function onCopy() {
    if (!url) {
      toast.error(t("askl.copy.unavailable"), {
        description: t("askl.copy.unavailableDesc"),
        action: {
          label: t("askl.copy.openConnect"),
          onClick: () => {
            window.location.href = "/connect";
          },
        },
      });
      return;
    }
    const ok = await copyTextWithFallback(url);
    if (ok) {
      attemptsRef.current = 0;
      setCopied(true);
      toast.success(t("askl.copy.copied"), {
        description: t("askl.copy.copiedDesc"),
      });
      setTimeout(() => setCopied(false), 1800);
      return;
    }
    attemptsRef.current += 1;
    if (attemptsRef.current < 2) {
      toast.message(t("askl.copy.retrying"), {
        description: t("askl.copy.retryingDesc"),
      });
      setTimeout(() => {
        void onCopy();
      }, 400);
      return;
    }
    toast.error(t("askl.copy.failed"), {
      description: t("askl.copy.failedDesc"),
      action: {
        label: t("askl.copy.openConnect"),
        onClick: () => {
          window.location.href = "/connect";
        },
      },
    });
  }

  return (
    <button
      type="button"
      onClick={onCopy}
      aria-label={t("askl.copy.aria")}
      className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-full border border-pearl/20 bg-pearl/5 px-3 py-1.5 text-xs font-semibold text-pearl/80 transition hover:bg-pearl/10 sm:w-auto"
    >
      {copied ? (
        <Check className="h-3.5 w-3.5 text-emerald-glow" />
      ) : (
        <Copy className="h-3.5 w-3.5" />
      )}
      <span className="max-w-[220px] truncate">
        {copied ? t("askl.copy.copiedLabel") : t("askl.copy.copyLabel")}
      </span>
    </button>
  );
}
