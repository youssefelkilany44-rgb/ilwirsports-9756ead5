import { useState } from "react";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { LiveNearYou } from "@/components/LiveNearYou";
import { SectionHeader } from "@/components/SectionHeader";
import { ReportingErrorBoundary } from "@/components/ReportingErrorBoundary";
import { getHomeFeed } from "@/lib/home.functions";
import { normalizeHomeFeed, type HomeFeed } from "@/lib/home-feed";
import { imgProps } from "@/lib/img";
import { useAuth } from "@/lib/auth";
import { isAuthError } from "@/lib/query-client";
import { logQueryError } from "@/lib/query-logger";
import { PremiumSessionCard } from "@/components/cards/PremiumSessionCard";
import {
  CheckCircle2,
  Trophy,
  MessagesSquare,
  MapPin,
  Clock,
  Users,
  Loader2,
  ShoppingBag,
  AlertTriangle,
} from "lucide-react";

export const Route = createFileRoute("/_tabs/")({
  head: () => ({
    meta: [
      { title: "ILWIR Sports — No Ego. Just ILWIR." },
      { name: "description", content: "Premium Islamic sports super-app: sessions, clubs, tournaments, deen, brotherhood, commerce." },
    ],
  }),
  component: HomeRoute,
});

function HomeRoute() {
  return (
    <ReportingErrorBoundary source="home-feed" fallback={({ error, reset }) => <HomeFallback error={error} reset={reset} />}>
      <HomePage />
    </ReportingErrorBoundary>
  );
}

function HomeFallback({ error, reset }: { error: Error; reset: () => void }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const ctx = {
    route: typeof window !== "undefined" ? window.location.pathname : "/",
    userAgent: typeof navigator !== "undefined" ? navigator.userAgent : "n/a",
    timestamp: new Date().toISOString(),
  };
  return (
    <>
      <div className="mx-5 my-12 rounded-3xl border border-border bg-card p-6 text-center shadow-elegant">
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-muted">
          <AlertTriangle className="h-5 w-5 text-gold" />
        </div>
        <h2 className="mt-3 font-display text-lg font-bold text-pearl">We hit a snag loading your feed</h2>
        <p className="mt-1 text-[12px] text-mist">The error has been reported. You can retry below.</p>
        <pre className="mt-3 max-h-24 overflow-auto rounded-xl border border-border bg-graphite/60 p-2 text-left text-[10px] text-mist">
          {error.message}
        </pre>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              reset();
              router.invalidate();
            }}
            className="rounded-full bg-gradient-emerald px-4 py-2 text-[11px] font-bold uppercase tracking-[0.2em] text-primary-foreground"
          >
            Try again
          </button>
          <button
            onClick={() => setOpen(true)}
            className="rounded-full border border-border bg-card px-4 py-2 text-[11px] font-bold uppercase tracking-[0.2em] text-pearl"
          >
            Error details
          </button>
          <Link
            to="/sessions"
            className="rounded-full border border-border bg-card px-4 py-2 text-[11px] font-bold uppercase tracking-[0.2em] text-pearl"
          >
            Browse sessions
          </Link>
        </div>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Error details</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-[12px]">
            <div>
              <p className="text-[10px] uppercase tracking-[0.2em] text-mist">Message</p>
              <p className="mt-1 break-words font-mono text-pearl">{error.message}</p>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-[0.2em] text-mist">Stack trace</p>
              <pre className="mt-1 max-h-64 overflow-auto rounded-md border border-border bg-graphite/60 p-2 font-mono text-[10px] text-mist">
                {error.stack ?? "no stack available"}
              </pre>
            </div>
            <div>
              <p className="text-[10px] uppercase tracking-[0.2em] text-mist">Report context</p>
              <pre className="mt-1 max-h-32 overflow-auto rounded-md border border-border bg-graphite/60 p-2 font-mono text-[10px] text-mist">
                {JSON.stringify({ source: "home-feed", ...ctx }, null, 2)}
              </pre>
            </div>
            <p className="text-[10px] text-mist">
              This information has been reported automatically. You can copy it for support.
            </p>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}


function fmtTime(iso: string) {
  try {
    return new Date(iso).toLocaleString(undefined, {
      weekday: "short",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return "TBD";
  }
}

function HomeSkeleton() {
  return (
    <div className="animate-pulse">
      <section className="px-5 pt-5">
        <div className="h-3 w-40 rounded bg-graphite" />
        <div className="mt-3 h-8 w-3/4 rounded bg-graphite" />
        <div className="mt-2 h-8 w-2/3 rounded bg-graphite" />
      </section>
      <section className="mx-5 mt-6 grid grid-cols-3 gap-2.5">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-16 rounded-2xl border border-border bg-card" />
        ))}
      </section>
      <div className="mt-6 flex gap-3 overflow-hidden px-5">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-40 min-w-[260px] rounded-3xl border border-border bg-card" />
        ))}
      </div>
      <div className="mx-5 mt-6 h-24 rounded-3xl border border-border bg-card" />
      <div className="mt-6 flex gap-3 overflow-hidden px-5">
        {[0, 1].map((i) => (
          <div key={i} className="h-44 min-w-[220px] rounded-3xl border border-border bg-card" />
        ))}
      </div>
    </div>
  );
}

function HomePage() {
  const fetchFeed = useServerFn(getHomeFeed);
  const { isAuthenticated, loading: authLoading } = useAuth();
  const { data, isLoading } = useQuery({
    queryKey: ["home-feed"],
    // Only fire once the Supabase session has hydrated, otherwise the protected
    // server fn 401s and the SSR/React tree shows an error state on first paint.
    enabled: isAuthenticated,
    queryFn: async () => {
      try {
        return await fetchFeed({ data: {} as any });
      } catch (err) {
        // 401/403 means the session lapsed — return an empty feed instead of
        // throwing so the UI keeps rendering and the _tabs guard can redirect.
        if (isAuthError(err)) return normalizeHomeFeed(null);
        logQueryError(["home-feed"], err, { source: "home-feed.query" });
        throw err;
      }
    },
    retry: (count, err) => !isAuthError(err) && count < 2,
    staleTime: 60_000,
    gcTime: 10 * 60_000,
    placeholderData: (prev) => prev,
  });

  // While auth is still resolving OR the first fetch is in-flight, show the
  // skeleton — never the bare spinner — so the layout stays stable.
  if (authLoading || (isLoading && !data)) {
    return <HomeSkeleton />;
  }
  if (!data) {
    return <HomeSkeleton />;
  }

  const feed: HomeFeed = normalizeHomeFeed(data);
  const greetingName = feed.profile?.display_name?.split(" ")[0] ?? "akhi";
  const { sessions, liveCount, liveSessionId, clubs, products, sponsors, whatsapp, stats, featuredTournament } = feed;

  return (
    <div>
      {/* Hero greeting */}
      <section className="relative px-5 pt-6">
        {/* Aurora wash */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 -top-6 h-56 -z-10"
          style={{
            background:
              "radial-gradient(60% 70% at 30% 0%, oklch(0.68 0.16 158 / 0.22), transparent 70%), radial-gradient(40% 60% at 90% 10%, oklch(0.78 0.12 82 / 0.14), transparent 70%)",
          }}
        />
        <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-mist">
          As-salāmu ʿalaykum, {greetingName}
        </p>
        <h1 className="mt-1 font-display text-[28px] font-bold leading-[1.05] text-pearl">
          Lead with <span className="text-gradient-emerald">workrate</span>.
          <br />
          Play with <span className="text-gradient-gold">ikhlas</span>.
        </h1>
        <span aria-hidden className="mt-3 block h-px w-16 rounded-full bg-gradient-emerald" />
      </section>

      <LiveNearYou count={liveCount} liveSessionId={liveSessionId ?? undefined} />

      {/* Quick stats */}
      <section className="mx-5 mt-5 grid grid-cols-3 gap-2.5">
        {[
          { label: "Sessions", value: String(stats.sessions), tone: "emerald" as const },
          { label: "Clubs", value: String(clubs.length), tone: "emerald" as const },
          { label: "MVPs", value: String(stats.mvps), tone: "gold" as const },
        ].map((s) => (
          <div
            key={s.label}
            className={
              "rounded-2xl border bg-[var(--surface-glass)] p-3 text-center backdrop-blur-xl shadow-depth-1 transition-[box-shadow,border-color] duration-[var(--dur-base)] ease-[var(--ease-spring)] " +
              (s.tone === "gold"
                ? "border-[var(--border-active-gold)] glow-gold-sm"
                : "border-[var(--border-active-emerald)] glow-emerald-sm")
            }
          >
            <p className={"font-display text-xl font-bold " + (s.tone === "gold" ? "text-gold" : "text-pearl")}>{s.value}</p>
            <p className="text-[10px] uppercase tracking-[0.2em] text-mist">{s.label}</p>
          </div>
        ))}
      </section>

      {/* Nearby sessions */}
      <SectionHeader eyebrow="Nearby" title="Sessions tonight" />
      {sessions.length === 0 ? (
        <div className="mx-5 rounded-3xl border border-border bg-card p-6 text-center">
          <p className="text-sm text-mist">No upcoming sessions yet.</p>
          <Link
            to="/sessions/new"
            className="mt-3 inline-flex rounded-full bg-gradient-emerald px-4 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-primary-foreground"
          >
            Host a session
          </Link>
        </div>
      ) : (
        <div className="flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 pb-2">
          {sessions.map((s: any) => (
            <Link
              key={s.id}
              to="/sessions/$sessionId"
              params={{ sessionId: s.id }}
              className="snap-start min-w-[260px] rounded-3xl border border-border bg-card p-4 shadow-elegant transition hover:border-emerald-core/40"
            >
              <div className="flex items-center gap-1.5">
                <span className="rounded-full bg-emerald-core/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-emerald-glow">
                  {s.sports?.name ?? "Sport"}
                </span>
                {s.fee_cents > 0 ? (
                  <span className="rounded-full bg-gold/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-gold">
                    {(s.currency ?? "MYR")} {(s.fee_cents / 100).toFixed(0)}
                  </span>
                ) : (
                  <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-mist">
                    Free
                  </span>
                )}
              </div>
              <h3 className="mt-2 font-display text-[15px] font-bold leading-tight text-pearl line-clamp-2">
                {s.title}
              </h3>
              <div className="mt-2 grid grid-cols-1 gap-y-1 text-[11px] text-mist">
                <span className="flex items-center gap-1.5 truncate">
                  <MapPin className="h-3 w-3 text-emerald-core shrink-0" />
                  {s.venue_name ?? s.venue_address?.split(",")[0] ?? "TBD"}
                </span>
                <span className="flex items-center gap-1.5">
                  <Clock className="h-3 w-3 text-emerald-core" />
                  {fmtTime(s.start_at)}
                </span>
                <span className="flex items-center gap-1.5">
                  <Users className="h-3 w-3 text-emerald-core" />
                  cap {s.capacity}
                </span>
              </div>
              <div className="mt-3 text-right text-[10px] uppercase tracking-[0.2em] text-emerald-glow">
                Quick join →
              </div>
            </Link>
          ))}
        </div>
      )}

      {/* Tournament highlight */}
      <Link
        to={featuredTournament ? "/tournaments/$tournamentId" : "/tournaments"}
        params={featuredTournament ? { tournamentId: featuredTournament.id } : undefined as any}
        className="mx-5 mt-6 block overflow-hidden rounded-3xl border border-gold/30 bg-card shadow-gold-soft"
      >
        <div className="flex items-center gap-3 p-5">
          <div className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-gold">
            <Trophy className="h-6 w-6 text-onyx" />
          </div>
          <div className="flex-1">
            <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-gold">
              {featuredTournament ? "Featured tournament" : "Tournaments"}
            </p>
            <p className="font-display text-base font-bold text-pearl line-clamp-1">
              {featuredTournament?.name ?? "Brackets · Live scoring · MVP voting"}
            </p>
            <p className="text-[11px] text-mist">
              {featuredTournament
                ? new Date(featuredTournament.starts_at).toLocaleDateString()
                : "Host or join a tournament"}
            </p>
          </div>
          <span className="rounded-full bg-gold px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-onyx">
            Enter
          </span>
        </div>
      </Link>

      {/* Recommended clubs */}
      <SectionHeader eyebrow="Brotherhood" title="Recommended clubs" />
      {clubs.length === 0 ? (
        <div className="mx-5 rounded-3xl border border-border bg-card p-6 text-center">
          <p className="text-sm text-mist">No clubs yet.</p>
          <Link
            to="/clubs/new"
            className="mt-3 inline-flex rounded-full bg-gradient-emerald px-4 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-primary-foreground"
          >
            Create a club
          </Link>
        </div>
      ) : (
        <div className="flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 pb-2">
          {clubs.map((c: any) => (
            <Link
              key={c.id}
              to="/clubs/$clubId"
              params={{ clubId: c.id }}
              className="snap-start min-w-[220px] overflow-hidden rounded-3xl border border-border bg-card shadow-elegant transition hover:border-gold/30"
            >
              <div className="relative h-24 w-full overflow-hidden bg-graphite">
                {c.banner_url && (
                  <img {...imgProps(c.banner_url, { width: 220, quality: 65 })} alt="" className="h-full w-full object-cover opacity-70" />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-card to-transparent" />
              </div>
              <div className="-mt-8 flex items-center gap-3 p-4">
                <div className="h-14 w-14 shrink-0 overflow-hidden rounded-2xl border border-border bg-graphite shadow-elegant">
                  {c.logo_url && <img {...imgProps(c.logo_url, { width: 56, quality: 70 })} alt="" className="h-full w-full object-cover" />}
                </div>
                <div className="min-w-0 flex-1 pt-3">
                  <p className="truncate font-display text-sm font-bold text-pearl">{c.name}</p>
                  <p className="text-[11px] text-mist">{c.sports?.name ?? "Club"} · {c.region ?? "—"}</p>
                  <p className="mt-1 text-[10px] uppercase tracking-[0.2em] text-emerald-glow">
                    {c.member_count ?? 0} members
                  </p>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}

      {/* WhatsApp Communities */}
      {whatsapp.length > 0 && (
        <>
          <SectionHeader eyebrow="Verified" title="WhatsApp communities" />
          <div className="space-y-2 px-5">
            {whatsapp.map((w: any) => (
              <div key={w.id} className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4">
                <div className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-core/15">
                  <MessagesSquare className="h-5 w-5 text-emerald-glow" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 truncate font-display text-sm font-semibold text-pearl">
                    {w.name}
                    {w.verified && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-glow" />}
                  </p>
                  <p className="text-[11px] text-mist">
                    {w.region ?? "—"} · {w.members_estimate ?? 0} members
                  </p>
                </div>
                <a
                  href={w.invite_url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="rounded-full border border-emerald-core/40 bg-emerald-core/10 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-glow"
                >
                  Join
                </a>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Jersey drops */}
      {products.length > 0 && (
        <>
          <SectionHeader eyebrow="Drops" title="Jersey drops" />
          <div className="grid grid-cols-2 gap-3 px-5">
            {products.slice(0, 4).map((p: any) => {
              const img = (p.product_images ?? []).sort(
                (a: any, b: any) => (a.position ?? 0) - (b.position ?? 0)
              )[0]?.url;
              return (
                <Link
                  key={p.id}
                  to="/store"
                  className="group relative block overflow-hidden rounded-3xl border border-border bg-card shadow-elegant transition hover:border-gold/30"
                >
                  <div className="relative aspect-[4/5] w-full overflow-hidden bg-graphite">
                    {img ? (
                      <img {...imgProps(img, { width: 240, quality: 70 })} alt="" className="h-full w-full object-cover transition duration-700 group-hover:scale-105" />
                    ) : (
                      <div className="grid h-full w-full place-items-center text-mist">
                        <ShoppingBag className="h-8 w-8" />
                      </div>
                    )}
                  </div>
                  <div className="flex items-end justify-between gap-2 p-3">
                    <div className="min-w-0">
                      <p className="truncate font-display text-[13px] font-semibold text-pearl">{p.title}</p>
                      <p className="text-[11px] text-mist">
                        {p.currency ?? "MYR"} {(p.price_cents / 100).toFixed(0)}
                      </p>
                    </div>
                    <span className="grid h-8 w-8 place-items-center rounded-full bg-gradient-emerald text-primary-foreground shadow-emerald-soft">
                      +
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        </>
      )}

      {/* Sponsors strip */}
      {sponsors.length > 0 && (
        <section className="mx-5 mt-8 mb-2 rounded-2xl border border-border bg-card/60 p-4">
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.3em] text-mist">
            Powered by
          </p>
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {sponsors.map((s: any) =>
              s.website ? (
                <a
                  key={s.id}
                  href={s.website}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="font-display text-[11px] font-bold uppercase tracking-[0.25em] text-pearl/70 hover:text-gold"
                >
                  {s.name}
                </a>
              ) : (
                <span key={s.id} className="font-display text-[11px] font-bold uppercase tracking-[0.25em] text-pearl/70">
                  {s.name}
                </span>
              )
            )}
          </div>
        </section>
      )}

      <p className="mt-6 px-5 text-center text-[10px] uppercase tracking-[0.3em] text-mist">
        Iman · Leadership · Workrate · Ikhlas · Respect
      </p>
    </div>
  );
}
