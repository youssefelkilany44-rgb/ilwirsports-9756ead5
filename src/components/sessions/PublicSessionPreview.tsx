/**
 * Cinematic, auth-free session preview rendered at /session/<slug> and
 * /join/<slug> when the viewer is not signed in. Drives sign-in conversion
 * with a session card (title, host, venue, when, sport, skill, fee) and a
 * single primary CTA that preserves the deep link via ?redirect=.
 */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { motion } from "framer-motion";
import { Link } from "@tanstack/react-router";
import { getPublicSessionHost } from "@/lib/public-session-host.functions";
import { LineupPitch } from "@/components/lineup/LineupPitch";
import { LineupTeamTabs } from "@/components/lineup/LineupTeamTabs";
import type { LineupView } from "@/components/lineup/types";
import { MapPin, Calendar, Users, ShieldCheck, Trophy, Loader2 } from "lucide-react";
import { APP_BRAND } from "@/lib/routes";
import { InstalledAppBanner } from "@/components/InstalledAppBanner";
import { InternalLinkGraph, buildGraphHubs } from "@/components/seo/InternalLinkGraph";
import { PageLocaleSwitcher } from "@/components/seo/PageLocaleSwitcher";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { formatPublicSessionWhenMYT } from "@/lib/session-preview-time";

export type PublicSessionPreviewData = {
  title: string;
  description: string | null;
  venueName: string | null;
  startAt: string;
  capacity: number;
  feeCents: number;
  currency: string;
  hostName: string;
  sportName: string | null;
  minSkill: string | null;
  isPublic: boolean;
};

/**
 * Loader-supplied public fields for the first paint. Every field is optional
 * and nullable: a degraded SSR read returns nothing for some of them, and the
 * live preview query fills the rest once it lands.
 */
export type PublicSessionPreviewSeed = {
  title?: string | null;
  sportName?: string | null;
  venueName?: string | null;
  startAt?: string | null;
  hostName?: string | null;
  capacity?: number | null;
  feeCents?: number | null;
  currency?: string | null;
  minSkill?: string | null;
};

export function PublicSessionPreview({
  data,
  initialPreview,
  loading,
  redirectPath,
  kind,
  lineup,
}: {
  data: PublicSessionPreviewData | null;
  /** Safe public fields resolved in the SSR loader while the live preview hydrates. */
  initialPreview?: PublicSessionPreviewSeed | null;
  loading: boolean;
  /** Path to resume after login, e.g. `/session/friday-futsal-kl`. */
  redirectPath: string;
  kind: "join" | "session";
  /** Lineup view from the caller. Nothing renders when absent or disabled. */
  lineup?: LineupView | null;
}) {
  const [lineupTeam, setLineupTeam] = useState<number>(lineup?.teams[0]?.index ?? 0);
  // Host avatar for the signed-out preview: the loader only carries the host's
  // display name, so the public profile photo is read separately (public
  // session only, public profile columns only).
  const hostFn = useServerFn(getPublicSessionHost);
  const previewSessionId = (() => {
    const m = /^\/sessions\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:[/?#]|$)/i.exec(
      redirectPath,
    );
    return m ? m[1] : null;
  })();
  const hostQ = useQuery({
    queryKey: ["public-session-host", previewSessionId],
    enabled: !!previewSessionId,
    staleTime: 10 * 60_000,
    retry: false,
    queryFn: () => hostFn({ data: { session_id: previewSessionId! } }),
  });
  const hostAvatarUrl = hostQ.data?.avatarUrl ?? null;
  // Do not hide public SSR facts behind the second client-side preview request.
  const publicTitle = data?.title ?? initialPreview?.title ?? null;
  const publicSport = data?.sportName ?? initialPreview?.sportName ?? null;
  const publicVenue = data?.venueName ?? initialPreview?.venueName ?? null;
  const publicStartAt = data?.startAt ?? initialPreview?.startAt ?? null;
  const publicHost = data?.hostName ?? initialPreview?.hostName ?? null;
  const publicCapacity = data?.capacity ?? initialPreview?.capacity ?? null;
  const publicMinSkill = data?.minSkill ?? initialPreview?.minSkill ?? null;
  const publicFeeCents = data?.feeCents ?? initialPreview?.feeCents ?? null;
  const publicCurrency = data?.currency ?? initialPreview?.currency ?? null;
  // Fixed SSR/browser display: the server may run UTC and the viewer
  // may be overseas. The session is in Malaysia, so always label MYT.
  const whenLabel = formatPublicSessionWhenMYT(publicStartAt);
  const feeLabel =
    publicFeeCents === null
      ? null
      : publicFeeCents <= 0
        ? "Free"
        : `${publicCurrency ?? "MYR"} ${(publicFeeCents / 100).toFixed(2)}`;

  return (
    <div className="relative min-h-dvh overflow-hidden bg-background">
      {/* Visitors reach this from a shared link or search with no in-app history,
          so this bar is their only route into the app.
          A real <Link>, not <BackButton>: this page is crawlable and
          BackButton renders a <button>, which crawlers cannot follow.
          Matches the pattern already used by BlogPost. */}
      <div className="sticky top-0 z-20 border-b border-border/30 bg-background/90 px-4 py-3 backdrop-blur-md">
        <Link
          to="/sessions"
          className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.22em] text-gold hover:text-gold/80"
        >
          ← Sessions
        </Link>
      </div>
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(55% 45% at 50% 0%, oklch(0.55 0.16 160 / 0.35), transparent 70%), radial-gradient(60% 50% at 80% 110%, oklch(0.55 0.10 82 / 0.18), transparent 70%)",
        }}
      />
      <div className="relative z-10 mx-auto flex min-h-dvh max-w-md flex-col px-6 pb-[max(env(safe-area-inset-bottom),24px)] pt-12">
        <motion.p
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-[10px] font-bold uppercase tracking-[0.4em] text-emerald-glow"
        >
          {APP_BRAND} · {kind === "join" ? "You're invited" : "Session preview"}
        </motion.p>

        <motion.h1
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.05 }}
          className="mt-3 font-display text-3xl font-bold leading-tight text-pearl"
        >
          {publicTitle ?? (loading ? "Loading session…" : "Session unavailable")}
        </motion.h1>

        {publicHost && (
          <p className="mt-2 flex items-center gap-2 text-sm text-mist">
            {hostAvatarUrl && (
              <img
                src={hostAvatarUrl}
                alt=""
                width={24}
                height={24}
                className="h-6 w-6 shrink-0 rounded-full object-cover object-center"
              />
            )}
            Hosted by <span className="text-pearl">{publicHost}</span>
          </p>
        )}

        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.12 }}
          className="mt-6 overflow-hidden rounded-3xl border border-emerald-core/20 bg-card/60 p-5 shadow-2xl backdrop-blur-xl"
        >
          <div className="flex items-start gap-3">
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-gradient-emerald shadow-emerald-soft">
              {loading ? (
                <Loader2 className="h-5 w-5 animate-spin text-primary-foreground" />
              ) : (
                <DiamondIcon className="h-5 w-5 text-primary-foreground" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-[10px] uppercase tracking-[0.25em] text-mist">
                {publicSport ?? "Session"}
              </p>
              <p className="mt-1 truncate font-display text-base font-bold text-pearl">
                {publicTitle ?? "—"}
              </p>
            </div>
          </div>

          {publicVenue && (
            <Row icon={<MapPin className="h-3.5 w-3.5" />} label="Venue" value={publicVenue} />
          )}
          {whenLabel && (
            <Row icon={<Calendar className="h-3.5 w-3.5" />} label="When" value={whenLabel} />
          )}
          {publicCapacity !== null && (
            <Row
              icon={<Users className="h-3.5 w-3.5" />}
              label="Capacity"
              value={`Up to ${publicCapacity} players`}
            />
          )}
          {publicMinSkill && (
            <Row icon={<Trophy className="h-3.5 w-3.5" />} label="Skill" value={publicMinSkill} />
          )}
          {feeLabel && (
            <Row icon={<DiamondIcon className="h-3.5 w-3.5" />} label="Fee" value={feeLabel} />
          )}

          <div className="mt-4 flex items-center gap-2 rounded-2xl border border-emerald-core/20 bg-emerald-core/5 px-3 py-2 text-[11px] text-emerald-glow">
            <ShieldCheck className="h-3.5 w-3.5" />
            Premium · prayer-aware · no ego
          </div>
        </motion.div>

        {lineup?.enabled && data && (
          <section aria-label="Lineup" className="mt-6">
            <h2 className="mb-3 font-display text-sm font-bold uppercase tracking-[0.2em] text-pearl">
              Lineup
            </h2>
            {lineup.teams.length > 1 && (
              <LineupTeamTabs
                teams={lineup.teams}
                active={lineupTeam}
                onChange={setLineupTeam}
                className="mb-4"
              />
            )}
            {/* Read-only for guests: no pick buttons. Private sessions show "Taken", never names. */}
            <LineupPitch
              view={lineup}
              teamIndex={lineupTeam}
              mode="view"
              canPick={false}
              anonymous={!data.isPublic}
              sport={data.sportName}
            />
          </section>
        )}

        {data?.description && (
          <p className="mt-5 text-sm leading-relaxed text-pearl/80">{data.description}</p>
        )}

        <div className="mt-auto pt-8">
          <p className="text-center text-[11px] text-mist">
            Sign in to join. Your spot stays attached to this link.
          </p>
          {/* R218: real SSR link, never a hydration-dependent click handler.
              A quick mobile tap before JavaScript boots must still reach login
              with the exact deep link and optional invite intact. */}
          <Link
            to="/login"
            search={{ redirect: redirectPath } as never}
            className="mt-3 block w-full rounded-full bg-gradient-to-r from-emerald-core to-emerald-glow py-3.5 text-center font-display text-xs font-bold uppercase tracking-[0.25em] text-background shadow-emerald-soft"
          >
            {kind === "join" ? "Sign in to join" : "Sign in to open"}
          </Link>
          <InstalledAppBanner
            href={redirectPath}
            source={kind === "join" ? "join-slug" : "session-slug"}
          />
          <Link
            to="/"
            className="mt-3 block text-center text-[10px] uppercase tracking-[0.3em] text-mist hover:text-pearl"
          >
            Browse ILWIR first
          </Link>
        </div>

        <InternalLinkGraph
          title="Connected on ILWIR"
          hubs={buildGraphHubs(
            data?.sportName
              ? [
                  {
                    label: `All ${data.sportName} sessions`,
                    href: `/discover?sport=${encodeURIComponent(data.sportName.toLowerCase())}`,
                  },
                  { label: `${data.sportName} in Malaysia`, href: "/sports-malaysia" },
                ]
              : [],
          )}
        />

        {(() => {
          const slug = redirectPath.split("/").filter(Boolean).pop();
          return slug ? <PageLocaleSwitcher kind="session" slug={slug} /> : null;
        })()}
      </div>
    </div>
  );
}

function Row({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="mt-3 flex items-center gap-3 text-sm text-pearl/85">
      <span className="grid h-7 w-7 place-items-center rounded-full border border-border bg-card/60 text-mist">
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[10px] uppercase tracking-[0.25em] text-mist">{label}</p>
        <p className="truncate">{value}</p>
      </div>
    </div>
  );
}
