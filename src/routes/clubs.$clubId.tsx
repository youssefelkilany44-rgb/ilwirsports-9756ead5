import { createFileRoute, redirect, Link, useNavigate } from "@tanstack/react-router";
import {
  isOgCardPath,
  OG_CARD_HEIGHT,
  OG_CARD_TYPE,
  OG_CARD_WIDTH,
  ogCardUrl,
} from "@/lib/og-cards";
import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowLeft,
  Loader2,
  Megaphone,
  Trophy,
  Users,
  Calendar,
  Pin,
  Trash2,
  Share2,
  LogIn,
  DoorOpen,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { requireAuthClient } from "@/lib/require-auth-client";
import { ClubCrest } from "@/components/clubs/ClubCrest";
import { clubBannerGradient } from "@/lib/club-crest";
import { ClubShareSheet } from "@/components/clubs/ClubShareSheet";
import { StaffClubChip } from "@/components/staff/StaffClubChip";
import { ClubXpStandings } from "@/components/clubs/ClubXpStandings";
import { ClubFeeJoinSheet } from "@/components/clubs/ClubFeeJoinSheet";
import { getClubSportVocab } from "@/lib/club-sport-vocab";
import { leagueFormatLabel } from "@/lib/competition-format";
import { useI18n } from "@/lib/i18n";
import { mergeSponsors, sponsorTierLabel, sponsorTierPillClass } from "@/lib/sponsor-tier";
import { EmptyState, ErrorState } from "@/components/ui/empty-state";
import { Shimmer } from "@/components/ui/Shimmer";

import { PlayerChip } from "@/components/identity/PlayerChip";

import {
  getClubDetail,
  getClubPublicPreview,
  joinClub,
  leaveClub,
  postAnnouncement,
  deleteAnnouncement,
  listClubSocialLinks,
  listClubSponsorBoard,
} from "@/lib/clubs.functions";
import {
  getMyJoinRequest,
  requestToJoinClub,
  withdrawJoinRequest,
} from "@/lib/club-join-requests.functions";
import { ClubSocialLinks } from "@/components/clubs/ClubSocialLinks";

import { RouteErrorFallback } from "@/components/RouteErrorFallback";
import { BackButton } from "@/components/navigation/BackButton";

export const Route = createFileRoute("/clubs/$clubId")({
  beforeLoad: async ({ location }) => requireAuthClient({ from: location.href }),
  loader: async ({ params }) => {
    try {
      const res = await getClubPublicPreview({ data: { id: params.clubId } });
      return { preview: res.found ? res : null };
    } catch {
      return { preview: null };
    }
  },
  head: ({ params, loaderData }) => {
    const p = loaderData?.preview;
    const url = `https://ilwirsports.app/clubs/${params.clubId}`;
    const title = p ? `${p.name} — Club on ILWIR SPORTS` : "Club — ILWIR SPORTS";
    const desc = p
      ? (p.description?.slice(0, 155) ??
        `${p.name}${p.region ? ` · ${p.region}` : ""} · ${p.memberCount ?? 0} members on ILWIR SPORTS.`)
      : "A club on ILWIR SPORTS — sessions, crew, rankings, announcements.";
    const shareImage =
      p?.bannerUrl || p?.logoUrl || ogCardUrl("https://ilwirsports.app", p?.sportSlug);
    const meta = [
      { title },
      { name: "description", content: desc },
      { property: "og:title", content: title },
      { property: "og:description", content: desc },
      { property: "og:url", content: url },
      { property: "og:type", content: "website" },
      // Share image, best first: the club's own 1200x630-ish banner, then its
      // logo, then the branded card for its sport. Before this the page fell
      // back to *nothing* when a club had no logo, and a square logo makes a
      // poor link preview, so most of the 113 club pages shared bare.
      { property: "og:image", content: shareImage },
      { property: "og:image:secure_url", content: shareImage },
      { property: "og:image:alt", content: title },
      // Only our own cards have a size we can state as fact; a club upload is
      // an arbitrary image and guessing its dimensions crops the preview.
      ...(isOgCardPath(shareImage)
        ? [
            { property: "og:image:type", content: OG_CARD_TYPE },
            { property: "og:image:width", content: String(OG_CARD_WIDTH) },
            { property: "og:image:height", content: String(OG_CARD_HEIGHT) },
            { name: "twitter:card", content: "summary_large_image" },
          ]
        : []),
      { name: "twitter:image", content: shareImage },
    ];
    const scripts = p
      ? [
          {
            type: "application/ld+json",
            children: JSON.stringify({
              "@context": "https://schema.org",
              "@type": "SportsOrganization",
              name: p.name,
              url,
              ...(p.logoUrl ? { logo: p.logoUrl } : {}),
              ...(p.description ? { description: p.description } : {}),
              ...(p.region ? { areaServed: p.region } : {}),
            }),
          },
        ]
      : undefined;
    return {
      meta,
      links: [{ rel: "canonical", href: url }],
      ...(scripts ? { scripts } : {}),
    };
  },
  component: ClubDetailPage,
  errorComponent: ({ error, reset }) => (
    <RouteErrorFallback
      source="route:clubs.$clubId"
      error={error}
      reset={reset}
      title="Club not found"
      description="We couldn't load this club right now."
      primary={{ kind: "link", to: "/clubs", label: "Discover clubs" }}
      secondary={{ kind: "retry", label: "Retry" }}
    />
  ),
  notFoundComponent: () => (
    <RouteErrorFallback
      source="route:clubs.$clubId:notfound"
      error={new Error("club not found")}
      reset={() => {}}
      title="Club not found"
      primary={{ kind: "link", to: "/clubs", label: "Discover clubs" }}
    />
  ),
});

const TABS = [
  "Overview",
  "Crew",
  "Sessions",
  "Competitions",
  "Rankings",
  "Announcements",
  "About",
] as const;
type Tab = (typeof TABS)[number];

function ClubDetailPage() {
  const { clubId } = Route.useParams();
  const { t } = useI18n();
  const nav = useNavigate();
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>("Overview");
  const [annTitle, setAnnTitle] = useState("");
  const [annBody, setAnnBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [feeSheetOpen, setFeeSheetOpen] = useState(false);
  const [askOpen, setAskOpen] = useState(false);
  const [askNote, setAskNote] = useState("");

  const fetchDetail = useServerFn(getClubDetail);
  const join = useServerFn(joinClub);
  const leave = useServerFn(leaveClub);
  const postAnn = useServerFn(postAnnouncement);
  const delAnn = useServerFn(deleteAnnouncement);
  const askFn = useServerFn(requestToJoinClub);
  const withdrawFn = useServerFn(withdrawJoinRequest);
  const myRequestFn = useServerFn(getMyJoinRequest);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["club", clubId],
    queryFn: () => fetchDetail({ data: { id: clubId } }),
  });

  const clubUuid = (data?.club as { id?: string } | undefined)?.id;
  // The viewer's own standing with this club — so the button can say
  // "Requested" instead of offering to ask twice.
  const { data: myRequest } = useQuery({
    enabled: !!clubUuid,
    queryKey: ["club-my-join-request", clubUuid],
    queryFn: () => myRequestFn({ data: { clubId: clubUuid! } }),
  });
  const refreshJoinState = () => {
    qc.invalidateQueries({ queryKey: ["club-my-join-request", clubUuid] });
    qc.invalidateQueries({ queryKey: ["club", clubId] });
  };
  const askRequest = useMutation({
    mutationFn: () =>
      askFn({ data: { clubId: clubUuid!, message: askNote.trim() || undefined } }),
    onSuccess: () => {
      setAskOpen(false);
      setAskNote("");
      refreshJoinState();
      toast.success("Request sent to the club");
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not send that request"),
  });
  const withdrawRequest = useMutation({
    mutationFn: (requestId: string) => withdrawFn({ data: { requestId } }),
    onSuccess: () => {
      refreshJoinState();
      toast.success("Request withdrawn");
    },
    onError: (e: any) => toast.error(e?.message ?? "Could not withdraw that request"),
  });

  // Social links and the sponsor board are separate reads (migration
  // 20260824160500). They are deliberately NOT part of the detail loader:
  // the route param may be a slug, these fns take the uuid, and — until the
  // migration reaches prod — they throw. Kept as their own optional queries so
  // a missing table degrades to "no rail" instead of a broken club page.
  const fetchSocials = useServerFn(listClubSocialLinks);
  const fetchSponsorBoard = useServerFn(listClubSponsorBoard);

  const { data: socialData } = useQuery({
    queryKey: ["club-socials", clubUuid],
    queryFn: () => fetchSocials({ data: { clubId: clubUuid as string } }),
    enabled: !!clubUuid,
    retry: false,
  });
  const { data: boardData } = useQuery({
    queryKey: ["club-sponsor-board", clubUuid],
    queryFn: () => fetchSponsorBoard({ data: { clubId: clubUuid as string } }),
    enabled: !!clubUuid,
    retry: false,
  });

  // Two sponsor sources now exist: the curated club_sponsors_board and the older
  // club_sponsors → sponsors join. Show one board, board rows first (they carry
  // display_order), and drop a legacy duplicate of the same name so a club that
  // has been migrated does not show every sponsor twice.
  const sponsorPills = useMemo(() => mergeSponsors(boardData?.sponsors, data?.sponsors), [
    boardData,
    data,
  ]);

  // Tabs earn their place: an empty Crew/Competitions/Announcements pill is
  // clutter, not navigation. Admins keep Competitions and Announcements even
  // at zero — those tabs are where they create. The active tab falls back to
  // Overview if its section disappears from under it (e.g. after leaving).
  const visibleTabs = useMemo(() => {
    const admin = data?.meRole === "owner" || data?.meRole === "admin";
    const tournaments = (((data as any)?.tournaments as any[]) ?? []).length;
    const leagues = (((data as any)?.leagues as any[]) ?? []).length;
    const counts: Record<Tab, number> = {
      Overview: 1,
      Crew: ((data?.members as any[]) ?? []).length,
      Sessions: Math.max(((data?.sessions as any[]) ?? []).length, 1),
      Competitions: admin ? Math.max(tournaments + leagues, 1) : tournaments + leagues,
      Rankings: Math.max(((data?.rankings as any[]) ?? []).length, 1),
      Announcements: admin
        ? Math.max(((data?.announcements as any[]) ?? []).length, 1)
        : ((data?.announcements as any[]) ?? []).length,
      About: 1,
    };
    return TABS.filter((t) => counts[t] > 0);
  }, [data]);
  useEffect(() => {
    if (!visibleTabs.includes(tab)) setTab("Overview");
  }, [visibleTabs, tab]);

  if (isLoading) {
    return (
      <div className="min-h-screen px-5 pt-6 space-y-4">
        <div className="relative h-40 w-full overflow-hidden rounded-3xl border border-border bg-card/60">
          <Shimmer />
        </div>
        <div className="relative h-20 w-full overflow-hidden rounded-2xl border border-border bg-card/60">
          <Shimmer />
        </div>
        <div className="relative h-56 w-full overflow-hidden rounded-2xl border border-border bg-card/60">
          <Shimmer />
        </div>
      </div>
    );
  }
  if (isError) {
    return (
      <div className="min-h-screen pt-6">
        <ErrorState
          title="Couldn't load this club"
          description="Check your connection and try again."
          action={
            <button
              onClick={() => refetch()}
              className="inline-flex items-center rounded-full border border-gold/40 bg-gold/10 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.22em] text-gold"
            >
              Try again
            </button>
          }
        />
      </div>
    );
  }
  if (!data) {
    return (
      <div className="min-h-screen pt-6">
        <EmptyState
          icon={Users}
          title="Club not found"
          description="It may have been removed or set to private."
          action={
            <Link
              to="/clubs"
              className="inline-flex items-center rounded-full border border-gold/40 bg-gold/10 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.22em] text-gold"
            >
              Back to clubs
            </Link>
          }
        />
      </div>
    );
  }

  const c: any = data.club;
  const isAdmin = data.meRole === "owner" || data.meRole === "admin";
  const isMember = !!data.meRole;
  // A directory hub is nobody's club — the same rule joinClub uses. It can
  // never present a paid door, whatever rows happen to hang off it.
  const isHub = (((c as any).listing_kind ?? "directory") as string) !== "community";
  const hasPaidPlans = !isHub && (data.plans ?? []).length > 0;
  const joinPolicy = ((c as any).join_policy ?? "open") as "open" | "request" | "closed";
  const isClosed = joinPolicy === "closed" || (c as any).is_recruiting === false;
  const needsRequest = !isClosed && joinPolicy === "request";

  async function toggleMembership() {
    if (busy) return;
    // Only a real club that sells a membership opens the payment sheet.
    // hasPaidPlans is hub-guarded, so a seeded test plan sitting on a public
    // directory hub can no longer replace Join with a paywall.
    if (!isMember && hasPaidPlans) {
      setFeeSheetOpen(true);
      return;
    }
    // A request-only club has a queue, not a turnstile.
    if (!isMember && needsRequest) {
      setAskOpen(true);
      return;
    }
    setBusy(true);
    try {
      if (isMember) {
        await leave({ data: { clubId: c.id } });
        toast.success("Left club");
      } else {
        await join({ data: { clubId: c.id } });
        toast.success("Welcome to the crew");
      }
      qc.invalidateQueries({ queryKey: ["club", clubId] });
      qc.invalidateQueries({ queryKey: ["my-clubs"] });
    } catch (e: any) {
      toast.error(e?.message ?? "Action failed");
    } finally {
      setBusy(false);
    }
  }

  async function submitAnnouncement() {
    if (!annTitle.trim()) return;
    setBusy(true);
    try {
      await postAnn({
        data: { clubId: c.id, title: annTitle.trim(), body: annBody.trim() || undefined },
      });
      setAnnTitle("");
      setAnnBody("");
      qc.invalidateQueries({ queryKey: ["club", clubId] });
      toast.success("Announcement posted");
    } catch (e: any) {
      toast.error(e?.message ?? "Failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-background pb-28">
      <div
        className="relative h-44 w-full bg-cover bg-center"
        style={
          c.banner_url
            ? { backgroundImage: `url(${c.banner_url})` }
            : { background: clubBannerGradient(c) }
        }
      >
        <div className="absolute inset-0 bg-gradient-to-b from-transparent to-background/80" />
        <BackButton fallbackTo="/clubs" />
      </div>

      <div className="-mt-12 px-5">
        <div className="flex items-end gap-3">
          <div className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-3xl border-4 border-background bg-graphite shadow-elegant">
            <ClubCrest club={c} size={80} />
          </div>
          <div className="flex-1 pb-1 min-w-0">
            <h1 className="font-display text-2xl font-bold text-pearl truncate">{c.name}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-mist">
              {(c as any)?.sport?.name ? (
                <span className="rounded-full bg-card/70 px-2 py-0.5 text-pearl/90 capitalize">
                  {(c as any).sport.name}
                </span>
              ) : null}
              <span>{c.member_count} members</span>
              {/* Reliability is already shown on the clubs list — carry it into the
                  detail hero so it doesn't vanish when a player taps through.
                  Rendered only when the lazy job has computed it (nullable). */}
              {typeof (c as any).reliability_pct === "number" ? (
                <span className="rounded-full border border-mist/15 bg-card px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.2em] text-mist/70">
                  {t("clubs.reliability", { percent: (c as any).reliability_pct })}
                </span>
              ) : null}
              {c.region ? <span>· {c.region}</span> : null}
              {data.sessions.length > 0 ? <span>· {data.sessions.length} upcoming</span> : null}
            </div>
          </div>
          <button
            onClick={() => setShareOpen(true)}
            aria-label="Share club"
            className="grid h-9 w-9 place-items-center rounded-full border border-border bg-card text-mist"
          >
            <Share2 className="h-4 w-4" />
          </button>
          {/* The CTA answers "what does THIS club want from me?" — one honest
              verb per state. A member's door is the room, not a membership
              toggle; leaving is a quiet secondary, because nobody joins a club
              to leave it and the primary slot should not spend its one job on
              an exit. */}
          {isMember ? (
            <div className="flex shrink-0 flex-col items-end gap-1.5">
              <motion.button
                onClick={() => nav({ to: "/clubs/$clubId/room", params: { clubId } })}
                whileTap={{ scale: 0.96 }}
                transition={{ type: "spring", duration: 0.3, bounce: 0 }}
                className="inline-flex items-center gap-1.5 rounded-full bg-gradient-emerald px-4 py-2 text-[11px] font-bold uppercase tracking-[0.22em] text-primary-foreground shadow-emerald-soft"
              >
                <DoorOpen className="h-3.5 w-3.5" />
                Enter club room
              </motion.button>
              {data.meRole !== "owner" && (
                <button
                  onClick={toggleMembership}
                  disabled={busy}
                  className="text-[10px] uppercase tracking-[0.18em] text-mist/60 underline-offset-4 hover:text-mist hover:underline disabled:opacity-50"
                >
                  Leave
                </button>
              )}
            </div>
          ) : (
            <motion.button
              onClick={toggleMembership}
              disabled={busy || isClosed || myRequest?.request?.status === "pending"}
              whileTap={{ scale: 0.96 }}
              transition={{ type: "spring", duration: 0.3, bounce: 0 }}
              className={`inline-flex relative overflow-hidden shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-[11px] font-bold uppercase tracking-[0.22em] disabled:opacity-50 ${
                myRequest?.request?.status === "pending" || isClosed
                  ? "border border-border bg-card text-mist"
                  : hasPaidPlans
                    ? "border border-gold/40 bg-gold/15 text-gold shadow-[0_0_24px_-8px_oklch(0.78_0.12_82/0.5)]"
                    : "bg-gradient-emerald text-primary-foreground shadow-emerald-soft"
              }`}
            >
              {isClosed ? (
                // "Closed" alone read as an error state. The club is not gone,
                // it is simply not taking members right now.
                "Recruiting closed"
              ) : myRequest?.request?.status === "pending" ? (
                "Requested"
              ) : hasPaidPlans ? (
                <>
                  {/* Gold shimmer sweep on the one CTA that carries a price —
                      motion-safe only, hidden entirely under reduced motion
                      (same discipline PremiumSurfaceKit's sweep uses). */}
                  <span
                    aria-hidden
                    className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-gold/30 to-transparent motion-safe:animate-[ilwir-premium-shimmer_2.6s_ease-in-out_infinite] motion-reduce:hidden"
                  />
                  <LogIn className="relative h-3.5 w-3.5" />{" "}
                  <span className="relative">View membership</span>
                </>
              ) : needsRequest ? (
                <>
                  <LogIn className="h-3.5 w-3.5" /> Request to join
                </>
              ) : (
                <>
                  <LogIn className="h-3.5 w-3.5" /> Join free
                </>
              )}
            </motion.button>
          )}
        </div>

        {!isMember && isClosed && (
          <p className="mt-2 text-[11px] text-mist">
            Not recruiting right now — ask an organiser for an invite.
          </p>
        )}
        {!isMember && !isClosed && myRequest?.request?.status === "pending" && (
          <p className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-mist">
            Your request is with the club.
            <button
              type="button"
              onClick={() => withdrawRequest.mutate(myRequest.request!.id)}
              disabled={withdrawRequest.isPending}
              className="underline underline-offset-4 disabled:opacity-50"
            >
              Withdraw
            </button>
          </p>
        )}
        {!isMember && !isClosed && myRequest?.request?.status === "declined" && (
          <p className="mt-2 text-[11px] text-mist">
            {myRequest.request.decline_reason
              ? `Declined — “${myRequest.request.decline_reason}”. You can ask again.`
              : "Your last request was declined. You can ask again."}
          </p>
        )}

        {askOpen && (
          <div className="mt-3 space-y-2 rounded-2xl border border-border bg-card/60 p-3">
            <textarea
              value={askNote}
              onChange={(e) => setAskNote(e.target.value.slice(0, 500))}
              rows={3}
              placeholder="Say hello (optional) — who you are, what you play."
              className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-emerald-glow/50"
            />
            <div className="flex gap-2">
              <button
                type="button"
                disabled={askRequest.isPending}
                onClick={() => askRequest.mutate()}
                className="flex-1 rounded-xl bg-gradient-emerald py-2.5 text-[11px] font-bold uppercase tracking-[0.2em] text-primary-foreground disabled:opacity-50"
              >
                Send request
              </button>
              <button
                type="button"
                onClick={() => setAskOpen(false)}
                className="shrink-0 rounded-xl border border-border px-4 text-[11px] font-bold uppercase tracking-[0.2em] text-mist"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* One-tap community rail, directly under the hero identity block —
            the first thing a visiting player wants is the WhatsApp group. */}
        <ClubSocialLinks className="mt-3" links={socialData?.links ?? []} />

        {isAdmin && (
          <div className="mt-3">
            <Link
              to="/clubs/$clubId/manage"
              params={{ clubId }}
              className="inline-flex items-center gap-1 rounded-full border border-gold/40 bg-gold/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-gold"
            >
              Manage console
            </Link>
          </div>
        )}
        {c.description && <p className="mt-3 text-sm leading-relaxed text-mist">{c.description}</p>}
      </div>

      <div className="px-5">
        <StaffClubChip clubId={c.id} />
      </div>

      <div className="mt-5 flex gap-2 overflow-x-auto px-5 pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {visibleTabs.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            aria-pressed={tab === t}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.2em] transition-colors ${
              tab === t ? "bg-pearl text-onyx" : "border border-border bg-card text-mist"
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      <div className="mt-5 px-5">
        {tab === "Overview" && (
          <div className="space-y-4">
            <Stat
              icon={<Users className="h-4 w-4 text-emerald-glow" />}
              label="Members"
              value={c.member_count}
            />
            <Stat
              icon={<Calendar className="h-4 w-4 text-emerald-glow" />}
              label="Upcoming sessions"
              value={data.sessions.length}
            />
            <Stat
              icon={<Megaphone className="h-4 w-4 text-emerald-glow" />}
              label="Announcements"
              value={data.announcements.length}
            />
            {sponsorPills.length > 0 && (
              <div>
                <h3 className="mb-2 text-[10px] font-bold uppercase tracking-[0.3em] text-mist">
                  Sponsors
                </h3>
                <div className="flex flex-wrap gap-2">
                  {/* Tier drives the pill palette; the sponsor links out when a
                      website/link is on file. Both were already being fetched
                      and discarded before this. */}
                  {sponsorPills.map((s) => {
                    const label = sponsorTierLabel(s.tier);
                    const inner = (
                      <>
                        {s.logo_url ? (
                          <img
                            src={s.logo_url}
                            alt=""
                            className="h-4 w-4 rounded-full object-cover"
                          />
                        ) : null}
                        <span className="font-semibold">{s.name}</span>
                        {label ? (
                          <span className="text-[9px] font-bold uppercase tracking-[0.18em] opacity-70">
                            {label}
                          </span>
                        ) : null}
                      </>
                    );
                    const cls = `inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] ${sponsorTierPillClass(
                      s.tier,
                    )}`;
                    return s.website ? (
                      <a
                        key={s.id}
                        href={s.website}
                        target="_blank"
                        rel="noopener noreferrer nofollow sponsored"
                        className={cls}
                      >
                        {inner}
                      </a>
                    ) : (
                      <span key={s.id} className={cls}>
                        {inner}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "Crew" && (
          <ul className="space-y-2">
            {(data.members as any[]).map((m) => (
              <li key={m.user_id} className="rounded-2xl border border-border bg-card p-3">
                <PlayerChip
                  userId={m.user_id}
                  displayName={m.profiles?.display_name ?? "Player"}
                  avatarUrl={m.profiles?.avatar_url}
                  tier={m.profiles?.display_tier}
                  size="md"
                  subline={
                    <span className="text-[10px] uppercase tracking-[0.22em] text-mist">
                      {m.role}
                    </span>
                  }
                />
              </li>
            ))}
          </ul>
        )}

        {tab === "Sessions" && (
          <ul className="space-y-2">
            {(data.sessions as any[]).length === 0 ? (
              <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-mist">
                No upcoming sessions.
              </p>
            ) : (
              (data.sessions as any[]).map((s) => (
                <Link
                  key={s.id}
                  to="/sessions/$sessionId"
                  params={{ sessionId: s.id }}
                  className="block rounded-2xl border border-border bg-card p-4"
                >
                  <p className="font-display text-sm font-bold text-pearl">{s.title}</p>
                  <p className="mt-1 text-[11px] text-mist">
                    {new Date(s.start_at).toLocaleString()} · {s.venue_name ?? "TBD"}
                  </p>
                </Link>
              ))
            )}
          </ul>
        )}

        {tab === "Competitions" &&
          (() => {
            const tournaments = ((data as any).tournaments as any[]) ?? [];
            const leagues = ((data as any).leagues as any[]) ?? [];
            const empty = tournaments.length === 0 && leagues.length === 0;
            return (
              <div className="space-y-4">
                {isAdmin && (
                  <div className="grid grid-cols-2 gap-2">
                    <Link
                      to="/tournaments/new"
                      search={{ clubId: c.id, clubIdInvalid: false }}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-gold/40 bg-gold/10 px-3 py-2.5 text-[11px] font-bold uppercase tracking-[0.2em] text-gold"
                    >
                      <Trophy className="h-3.5 w-3.5" /> Run tournament
                    </Link>
                    <Link
                      to="/leagues/new"
                      search={{ clubId: c.id, clubIdInvalid: false }}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-glow/40 bg-emerald-glow/10 px-3 py-2.5 text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-glow"
                    >
                      <Trophy className="h-3.5 w-3.5" /> Launch league
                    </Link>
                  </div>
                )}
                {empty ? (
                  <div className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-mist">
                    <Trophy className="mx-auto mb-2 h-5 w-5 text-gold" />
                    <p>No competitions yet.</p>
                    <p className="mt-1 text-[11px] text-mist/70">
                      {isAdmin
                        ? "Run a tournament or launch a league above — your members get notified."
                        : "The club hasn't organized any competitions yet. Check back soon."}
                    </p>
                  </div>
                ) : (
                  <>
                    {leagues.length > 0 && (
                      <div>
                        <p className="mb-2 text-[11px] uppercase tracking-[0.2em] text-mist">
                          Leagues
                        </p>
                        <ul className="space-y-2">
                          {leagues.map((l) => (
                            <Link
                              key={l.id}
                              to="/leagues/$leagueId"
                              params={{ leagueId: l.id }}
                              className="block rounded-2xl border border-border bg-card p-4"
                            >
                              <p className="font-display text-sm font-bold text-pearl">{l.name}</p>
                              <p className="mt-1 text-[11px] uppercase tracking-[0.2em] text-mist">
                                {leagueFormatLabel(l.format)} · {l.status}
                              </p>
                            </Link>
                          ))}
                        </ul>
                      </div>
                    )}
                    {tournaments.length > 0 && (
                      <div>
                        <p className="mb-2 text-[11px] uppercase tracking-[0.2em] text-mist">
                          Tournaments
                        </p>
                        <ul className="space-y-2">
                          {tournaments.map((t) => (
                            <Link
                              key={t.id}
                              to="/tournaments/$tournamentId"
                              params={{ tournamentId: t.id }}
                              className="block rounded-2xl border border-border bg-card p-4"
                            >
                              <p className="font-display text-sm font-bold text-pearl">{t.name}</p>
                              <p className="mt-1 text-[11px] uppercase tracking-[0.2em] text-mist">
                                {t.status}
                                {t.starts_at
                                  ? ` · ${new Date(t.starts_at).toLocaleDateString()}`
                                  : ""}
                              </p>
                            </Link>
                          ))}
                        </ul>
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })()}

        {tab === "Rankings" &&
          (() => {
            const vocab = getClubSportVocab((c as any)?.sport?.slug ?? null);
            return (
              <div className="space-y-4">
                <ClubXpStandings clubId={clubId} />
                <ul className="space-y-2">
                  {(data.rankings as any[]).length === 0 ? (
                    <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-mist">
                      No matches played yet.
                    </p>
                  ) : (
                    <>
                      <p className="px-1 text-[10px] uppercase tracking-[0.22em] text-mist">
                        {vocab.metricLabel} · {vocab.winsLabel} / {vocab.lossesLabel}
                      </p>
                      {(data.rankings as any[]).map((r, i) => (
                        <li
                          key={r.user_id}
                          className="flex items-center gap-3 rounded-2xl border border-border bg-card p-3"
                        >
                          <span className="grid h-7 w-7 place-items-center rounded-full bg-gold/15 text-[11px] font-bold text-gold">
                            {i + 1}
                          </span>
                          <div className="flex-1">
                            <p className="text-sm text-pearl">
                              {r.profiles?.display_name ?? "Player"}
                            </p>
                            <p className="text-[10px] uppercase tracking-[0.22em] text-mist">
                              {r.wins} {vocab.winsLabel[0]} · {r.losses} {vocab.lossesLabel[0]} ·{" "}
                              {r.mvp_count} MVP
                            </p>
                          </div>
                          <span className="font-display text-base font-bold text-emerald-glow">
                            {r.points}
                            <span className="ml-1 text-[10px] font-mono uppercase tracking-[0.18em] text-mist">
                              {vocab.metricSuffix}
                            </span>
                          </span>
                        </li>
                      ))}
                    </>
                  )}
                </ul>
              </div>
            );
          })()}

        {tab === "Announcements" && (
          <div className="space-y-3">
            {isAdmin && (
              <div className="space-y-2 rounded-2xl border border-border bg-card p-4">
                <input
                  value={annTitle}
                  onChange={(e) => setAnnTitle(e.target.value)}
                  placeholder="Announcement title"
                  className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-pearl placeholder:text-mist focus:border-emerald-core focus:outline-none"
                />
                <textarea
                  value={annBody}
                  onChange={(e) => setAnnBody(e.target.value)}
                  rows={3}
                  placeholder="Body (optional)"
                  className="w-full resize-none rounded-xl border border-border bg-background px-3 py-2 text-sm text-pearl placeholder:text-mist focus:border-emerald-core focus:outline-none"
                />
                <button
                  onClick={submitAnnouncement}
                  disabled={busy || !annTitle.trim()}
                  className="w-full rounded-full bg-gradient-emerald py-2.5 text-[11px] font-bold uppercase tracking-[0.22em] text-primary-foreground shadow-emerald-soft disabled:opacity-50"
                >
                  Post announcement
                </button>
              </div>
            )}
            {(data.announcements as any[]).length === 0 ? (
              <p className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-mist">
                No announcements yet.
              </p>
            ) : (
              (data.announcements as any[]).map((a) => (
                <article key={a.id} className="rounded-2xl border border-border bg-card p-4">
                  <div className="flex items-start gap-2">
                    {a.pinned && <Pin className="mt-0.5 h-3.5 w-3.5 text-gold" />}
                    <div className="flex-1">
                      <h3 className="font-display text-sm font-bold text-pearl">{a.title}</h3>
                      {a.body && <p className="mt-1 text-sm text-mist">{a.body}</p>}
                      <p className="mt-2 text-[10px] uppercase tracking-[0.22em] text-mist">
                        {new Date(a.created_at).toLocaleDateString()}
                      </p>
                    </div>
                    {isAdmin && (
                      <button
                        onClick={async () => {
                          await delAnn({ data: { id: a.id } });
                          qc.invalidateQueries({ queryKey: ["club", clubId] });
                        }}
                        className="grid h-7 w-7 place-items-center rounded-full border border-border text-mist"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </article>
              ))
            )}
          </div>
        )}

        {tab === "About" && (
          <div className="space-y-4">
            {c.description && (
              <div className="rounded-2xl border border-border bg-card p-4">
                <h3 className="mb-2 text-[10px] font-bold uppercase tracking-[0.3em] text-mist">
                  Story
                </h3>
                <p className="text-sm leading-relaxed text-pearl">{c.description}</p>
              </div>
            )}
            <div className="rounded-2xl border border-border bg-card p-4">
              <h3 className="mb-2 text-[10px] font-bold uppercase tracking-[0.3em] text-mist">
                Sport & Region
              </h3>
              <p className="text-sm text-pearl">
                {(c as any).sport?.name ?? "—"}
                {c.region ? ` · ${c.region}` : ""}
                {(c as any).city ? ` · ${(c as any).city}` : ""}
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-card p-4">
              <h3 className="mb-2 text-[10px] font-bold uppercase tracking-[0.3em] text-mist">
                Fee plan
              </h3>
              {(((data as any).plans as any[]) ?? []).length === 0 ? (
                <p className="text-sm text-mist">Free to join.</p>
              ) : (
                <ul className="space-y-2">
                  {((data as any).plans as any[]).map((p) => (
                    <li
                      key={p.id}
                      className="flex items-center justify-between rounded-xl border border-border bg-background px-3 py-2"
                    >
                      <span className="text-sm text-pearl">{p.name}</span>
                      <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-gold">
                        {p.currency} {(p.fee_cents / 100).toFixed(2)} · {p.period}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {(((data as any).whatsapp as any[]) ?? []).length > 0 && (
              <div className="rounded-2xl border border-border bg-card p-4">
                <h3 className="mb-2 text-[10px] font-bold uppercase tracking-[0.3em] text-mist">
                  WhatsApp
                </h3>
                <ul className="space-y-2">
                  {((data as any).whatsapp as any[]).map((w) => (
                    <li key={w.id}>
                      <a
                        href={w.invite_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex items-center justify-between rounded-xl border border-emerald-core/30 bg-emerald-core/10 px-3 py-2 text-sm text-emerald-glow"
                      >
                        <span className="truncate">{w.name}</span>
                        <span className="text-[10px] uppercase tracking-[0.2em]">Open</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>

      {shareOpen && (
        <ClubShareSheet
          club={{ id: c.id, slug: c.slug, name: c.name }}
          onClose={() => setShareOpen(false)}
        />
      )}
      {feeSheetOpen && (
        <ClubFeeJoinSheet
          clubId={c.id}
          onClose={() => setFeeSheetOpen(false)}
          onSubmitted={() => {
            qc.invalidateQueries({ queryKey: ["club", clubId] });
          }}
        />
      )}
    </div>
  );
}

function Stat({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: number | string;
}) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-border bg-card p-4">
      <div className="grid h-10 w-10 place-items-center rounded-full bg-emerald-core/15">
        {icon}
      </div>
      <div className="flex-1">
        <p className="text-[10px] uppercase tracking-[0.22em] text-mist">{label}</p>
        <p className="font-display text-lg font-bold text-pearl">{value}</p>
      </div>
    </div>
  );
}
