import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { motion } from "framer-motion";
import { Clock, Crown, Megaphone, Pin, Shield } from "lucide-react";
import { requireAuthClient } from "@/lib/require-auth-client";
import { useI18n } from "@/lib/i18n";
import { getClubDetail } from "@/lib/clubs.functions";
import { ClubChatSection } from "@/components/clubs/detail/ClubChatSection";
import type { SectionState, UnavailableReason } from "@/lib/club-sections";
import type { Authority } from "@/lib/club-authority";
import { transitions, tapStrong } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { BackButton } from "@/components/navigation/BackButton";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

export const Route = createFileRoute("/clubs_/$clubId/room")({
  beforeLoad: async () => requireAuthClient(),
  head: () => ({ meta: [{ title: "Club Room — ILWIR" }] }),
  component: ClubRoomPage,
});

export function ClubRoomPage() {
  const { clubId } = Route.useParams();
  const { t } = useI18n();
  const fetchDetail = useServerFn(getClubDetail);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ["club-room", clubId],
    queryFn: () => fetchDetail({ data: { id: clubId } }),
    staleTime: 15_000,
  });

  if (isLoading || !data) {
    return (
      <div className="grid min-h-[100svh] place-items-center text-mist">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-[var(--emerald-glow)] border-t-transparent" />
      </div>
    );
  }

  const c: any = data.club;
  const rankings = (data.rankings as any[]) ?? [];
  const announcements = (data.announcements as any[]) ?? [];
  const pinned = announcements.find((a) => a.pinned) ?? announcements[0];
  const sections = (data as any).sections ?? {};
  const reasons = (data as any).sectionReasons ?? {};
  const authority: Authority = (data as any).authority ?? "visitor";
  const chatState: SectionState = (sections.club_chat ?? "unavailable") as SectionState;
  const chatReason: UnavailableReason | undefined = reasons.club_chat ?? undefined;

  return (
    <div
      data-tab-accent="chats"
      data-chat-detached
      className="relative min-h-[100dvh] bg-background"
      style={{
        ["--composer-offset" as any]:
          "calc(env(safe-area-inset-bottom) + var(--bottom-safe-gap) + var(--kb-inset, 0px))",
        ["--composer-clearance" as any]:
          "calc(env(safe-area-inset-bottom) + var(--bottom-safe-gap) + var(--kb-inset, 0px) + 4.5rem)",
        paddingBottom: "var(--composer-clearance)",
      }}
    >
      <AmbientGlow />

      {/* Banner */}
      <section
        className="relative h-56 w-full bg-cover bg-center"
        style={
          c.banner_url
            ? { backgroundImage: `url(${c.banner_url})` }
            : {
                background:
                  "radial-gradient(120% 80% at 0% 0%, color-mix(in oklab, var(--emerald-core) 70%, transparent), transparent 60%), linear-gradient(135deg,#0e3a2c,#1c5b46)",
              }
        }
      >
        <div className="absolute inset-0 bg-gradient-to-b from-onyx/30 via-transparent to-background" />
        <BackButton fallbackTo={`/clubs/${clubId}`} label="Back to club" />
        <Link
          to="/clubs/$clubId"
          params={{ clubId }}
          className="absolute right-4 top-4 inline-flex items-center gap-1.5 rounded-2xl border border-white/10 bg-white/[0.06] px-3 py-2 text-[10px] font-bold uppercase tracking-[0.2em] text-pearl backdrop-blur-xl"
        >
          <DiamondIcon className="h-3 w-3 text-[var(--gold)]" /> Club page
        </Link>

        {/* Presence removed: the count was Math.round(member_count * 0.18), a fabricated
            figure with no presence source behind it (Principle V). */}
      </section>

      {/* Crest + name */}
      <div className="relative z-10 -mt-14 px-5">
        <div className="flex items-end gap-4">
          <div className="grid h-24 w-24 shrink-0 place-items-center overflow-hidden rounded-3xl border-4 border-background bg-graphite shadow-elegant">
            {c.logo_url ? (
              <img src={c.logo_url} alt="" className="h-full w-full object-cover" />
            ) : (
              <Shield className="h-9 w-9 text-[var(--gold)]" />
            )}
          </div>
          <div className="flex-1 pb-1">
            <p className="text-[10px] font-semibold uppercase tracking-[0.32em] text-mist">
              ILWIR · Club Room
            </p>
            <h1 className="font-display text-2xl font-bold tracking-tight text-pearl">{c.name}</h1>
            <p className="mt-1 text-[11px] text-mist">
              {c.member_count ?? 0} members{c.region ? ` · ${c.region}` : ""}
            </p>
          </div>
        </div>
      </div>

      {/* Live strip removed: "Tactical room · Live · 4 talking" was a hardcoded string,
          "Match recap · Last night" was fabricated, and "Crew lounge" used the invented
          presence count. None of the three had a feature or a data source behind it. */}

      {/* Pinned announcement */}
      {pinned && (
        <section className="relative z-10 mt-5 px-4">
          <motion.article
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={transitions.spring}
            className="relative overflow-hidden rounded-3xl border border-[var(--gold)]/25 bg-gradient-to-br from-[var(--gold)]/[0.08] via-white/[0.03] to-transparent p-5 backdrop-blur-xl"
          >
            <div
              aria-hidden
              className="absolute -top-16 -right-16 h-48 w-48 rounded-full opacity-50 blur-3xl"
              style={{
                background:
                  "radial-gradient(circle, color-mix(in oklab, var(--gold) 40%, transparent), transparent 70%)",
              }}
            />
            <div className="relative flex items-start gap-3">
              <div className="grid h-11 w-11 place-items-center rounded-2xl bg-[var(--gold)]/20 text-[var(--gold)]">
                <Megaphone className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-[var(--gold)]">
                    {pinned.pinned ? "Pinned · Announcement" : "Latest announcement"}
                  </span>
                  {pinned.pinned && <Pin className="h-3 w-3 text-[var(--gold)]" />}
                </div>
                <h3 className="mt-1 font-display text-lg font-bold leading-tight text-pearl">
                  {pinned.title}
                </h3>
                {pinned.body && (
                  <p className="mt-1.5 text-sm leading-relaxed text-pearl/80">{pinned.body}</p>
                )}
                <p className="mt-2 text-[10px] uppercase tracking-[0.22em] text-mist">
                  {new Date(pinned.created_at).toLocaleDateString()}
                </p>
              </div>
            </div>
          </motion.article>
        </section>
      )}

      {/* Top rankings */}
      <section className="relative z-10 mt-5 px-4">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-[10px] font-bold uppercase tracking-[0.26em] text-mist">
            Top of the board
          </h2>
          <Link
            to="/clubs/$clubId"
            params={{ clubId }}
            className="text-[10px] font-bold uppercase tracking-[0.22em] text-[var(--emerald-glow)]"
          >
            See full rankings →
          </Link>
        </div>
        {rankings.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-white/10 p-5 text-center text-xs text-mist">
            No matches played yet — be the first to put points on the board.
          </p>
        ) : (
          <ul className="grid grid-cols-3 gap-2">
            {rankings.slice(0, 3).map((r, i) => (
              <RankCard key={r.user_id} rank={i + 1} player={r} />
            ))}
          </ul>
        )}
      </section>

      {/* Club chat — honest live section (FR-E01).
          Renders real channel status and entry point when ready, or honest
          reason if restricted, failed, or unavailable.
          Never fabricates 'coming soon' (Principle V). */}
      <section className="relative z-10 mt-6 px-4">
        {chatState === "ready" ? (
          <ClubChatSection
            clubId={c.id}
            authority={authority}
            state={chatState}
            reason={chatReason}
            onRetry={() => refetch()}
          />
        ) : (
          <div>
            <h2 className="mb-2 text-[10px] font-bold uppercase tracking-[0.26em] text-mist">
              {t("club.room.chat.heading")}
            </h2>
            <div className="rounded-3xl border border-dashed border-white/10 bg-white/[0.03] p-6 text-center">
              <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-white/[0.04]">
                <Clock className="h-5 w-5 text-mist" />
              </div>
              <h3 className="mt-3 font-display text-base text-pearl/80">
                {chatReason === "failed"
                  ? "Couldn't load club chat"
                  : chatReason === "restricted"
                  ? "Club chat is restricted to members"
                  : t("club.room.chat.unavailableTitle")}
              </h3>
              <p className="mt-1 text-xs text-mist">
                {chatReason === "failed"
                  ? "We encountered an error loading this channel. Please try again."
                  : chatReason === "restricted"
                  ? "Join the club crew to participate in chat."
                  : t("club.room.chat.unavailableBody")}
              </p>
              {chatReason === "failed" && (
                <button
                  type="button"
                  onClick={() => refetch()}
                  className="mt-3 text-[10px] uppercase tracking-[0.18em] text-emerald-glow underline"
                >
                  Retry
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      <div className="h-8" />
    </div>
  );
}

function AmbientGlow() {
  return (
    <>
      <div
        aria-hidden
        className="pointer-events-none absolute top-40 -left-16 h-72 w-72 rounded-full opacity-40 blur-3xl"
        style={{
          background:
            "radial-gradient(circle, color-mix(in oklab, var(--emerald-glow) 30%, transparent), transparent 70%)",
        }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute top-[60vh] -right-20 h-80 w-80 rounded-full opacity-35 blur-3xl"
        style={{
          background:
            "radial-gradient(circle, color-mix(in oklab, var(--gold) 26%, transparent), transparent 70%)",
        }}
      />
    </>
  );
}

/* RoomChip removed with the fabricated Live strip it served. It was also a
   motion.button with whileTap and no onClick — the same unbound-control pattern as
   the chat Send button (FR-E02). */

function RankCard({ rank, player }: { rank: number; player: any }) {
  const tier =
    rank === 1
      ? "from-[var(--gold)]/30 to-[var(--gold)]/0 border-[var(--gold)]/40"
      : rank === 2
        ? "from-pearl/15 to-transparent border-white/15"
        : "from-[var(--emerald-core)]/25 to-transparent border-[var(--emerald-glow)]/25";
  return (
    <motion.li
      whileTap={tapStrong}
      transition={transitions.spring}
      className={cn(
        "relative overflow-hidden rounded-2xl border bg-gradient-to-br p-3 backdrop-blur-xl",
        tier,
      )}
    >
      <div className="flex items-center justify-between">
        <span className="grid h-7 w-7 place-items-center rounded-xl bg-onyx/70 text-[11px] font-bold text-pearl">
          {rank}
        </span>
        {rank === 1 && <Crown className="h-4 w-4 text-[var(--gold)]" />}
      </div>
      <p className="mt-3 truncate text-[12px] font-semibold text-pearl">
        {player.profiles?.display_name ?? "Player"}
      </p>
      <p className="mt-0.5 text-[9px] uppercase tracking-[0.18em] text-mist">
        {player.points ?? 0} pts
      </p>
      <p className="mt-0.5 text-[9px] text-mist/80">
        {player.wins ?? 0}W · {player.losses ?? 0}L
      </p>
    </motion.li>
  );
}
