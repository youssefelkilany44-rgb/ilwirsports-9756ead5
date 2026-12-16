import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import {
  isOgCardPath,
  OG_CARD_HEIGHT,
  OG_CARD_TYPE,
  OG_CARD_WIDTH,
  ogCardUrl,
} from "@/lib/og-cards";
import { useEffect, useMemo, useState } from "react";
import { canManageClub, isClubMember, type Authority } from "@/lib/club-authority";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { requireAuthClient } from "@/lib/require-auth-client";
import { useAuth } from "@/lib/auth";
import { aliasedClubSlug } from "@/lib/club-slug-aliases";
// One canonical section order (FR-016a) — every branch renders through it.
import {
  CLUB_SECTIONS,
  visibleSections,
  groupSectionsByActionTier,
  type ClubSectionSlot,
} from "@/lib/club-section-order";
import type { SectionState, UnavailableReason } from "@/lib/club-sections";
import { ClubHeader } from "@/components/clubs/detail/ClubHeader";
import { Organiser } from "@/components/clubs/detail/Organiser";
import { ClubActionTiersView } from "@/components/clubs/ClubActionTiersView";
import { NextSession } from "@/components/clubs/detail/NextSession";
import { Competitions } from "@/components/clubs/detail/Competitions";
import { useStaffLens } from "@/hooks/use-staff-lens";
import { useI18n } from "@/lib/i18n";
import { Announcements } from "@/components/clubs/detail/Announcements";
import { SocialLinks } from "@/components/clubs/detail/SocialLinks";
import { Roster } from "@/components/clubs/detail/Roster";
import { Rankings } from "@/components/clubs/detail/Rankings";
import { ClubFeeJoinSheet } from "@/components/clubs/ClubFeeJoinSheet";
import { ClubChatSection } from "@/components/clubs/detail/ClubChatSection";
import { ClubHistorySection } from "@/components/clubs/detail/ClubHistorySection";
import { ClubAboutMembershipSection } from "@/components/clubs/detail/ClubAboutMembershipSection";
import { mergeSponsors, sponsorTierLabel, sponsorTierPillClass } from "@/lib/sponsor-tier";
import { EmptyState, ErrorState } from "@/components/ui/empty-state";
import { Shimmer } from "@/components/ui/Shimmer";
import { Users, Calendar, Megaphone, ArrowLeft } from "lucide-react";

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
import { withDeadline, SSR_LOADER_DEADLINE_MS } from "@/lib/ssr-deadline";
import {
  getMyJoinRequest,
  requestToJoinClub,
  withdrawJoinRequest,
} from "@/lib/club-join-requests.functions";

import { RouteErrorFallback } from "@/components/RouteErrorFallback";

/**
 * A server function can answer a transient failure with a soft-fallback
 * envelope ({ fallback: true, ... }) and HTTP 200. That resolves as data, not
 * as an error, so isError stays false. Treat it as the failed read it is:
 * never render it as "this was deleted" or "you have none". Same standard as
 * the My Sessions list (see _tabs.sessions.tsx).
 */
function isSoftFallback(value: unknown): boolean {
  return (
    !!value && typeof value === "object" && (value as { fallback?: boolean }).fallback === true
  );
}

export const Route = createFileRoute("/clubs/$clubId")({
  beforeLoad: async ({ location, params }) => {
    // A renamed club keeps its old address working.
    const alias = aliasedClubSlug(params.clubId);
    if (alias) throw redirect({ to: "/clubs/$clubId", params: { clubId: alias }, replace: true });
    return requireAuthClient({ from: location.href });
  },
  loader: async ({ params }) => {
    try {
      // Timeout → preview null (generic head); the page's own queries load the club.
      const res = await withDeadline(
        getClubPublicPreview({ data: { id: params.clubId } }),
        SSR_LOADER_DEADLINE_MS,
        null,
        "clubs.$clubId preview",
      );
      return { preview: res?.found ? res : null };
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
      { property: "og:image", content: shareImage },
      { property: "og:image:secure_url", content: shareImage },
      { property: "og:image:alt", content: title },
      ...(isOgCardPath(shareImage)
        ? [
            { property: "og:image:type", content: OG_CARD_TYPE },
            { property: "og:image:width", content: String(OG_CARD_WIDTH) },
            { property: "og:image:height", content: String(OG_CARD_HEIGHT) },
            { name: "twitter:card", content: "summary_large_image" },
          ]
        : []),
      { name: "twitter:image", content: shareImage },
      // The /clubs/<slug> app page duplicates /club/<slug>, which is the page the
      // sitemap names and the one written for search. Keep this page for the app,
      // keep it out of the index. Robots goes last: when two robots tags render,
      // the last one is the one that counts.
      { name: "robots", content: "noindex, follow" },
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

function legacyAuthority(meRole: string | null): Authority {
  if (meRole === "owner") return "owner";
  if (meRole === "admin") return "admin";
  if (meRole) return "member";
  return "visitor";
}

export function ClubDetailPage() {
  const { clubId } = Route.useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const { t } = useI18n();
  // T010: ILWIR staff keep the create controls while the club switch is OFF.
  // The hook shares one cached read with every other staff-lens consumer.
  const { isStaff: isIlwirStaff } = useStaffLens();
  const [tab, setTab] = useState<Tab>("Overview");
  const [busy, setBusy] = useState(false);
  const [feeSheetOpen, setFeeSheetOpen] = useState(false);
  const [askOpen, setAskOpen] = useState(false);
  const [askNote, setAskNote] = useState("");

  // Gate the sign-in prompt on authConfirmed, never on loading: a wall built
  // from "still unknown" flashes at signed-in players.
  const { authConfirmed, user } = useAuth();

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

  const sponsorPills = useMemo(
    () => mergeSponsors(boardData?.sponsors, data?.sponsors),
    [boardData, data],
  );

  const visibleTabs = useMemo(() => {
    const admin = canManageClub(
      ((data as any)?.authority as Authority) ?? legacyAuthority(data?.meRole ?? null),
    );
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

  // A signed-out visitor is not a club that failed to load. The club read needs a
  // session, and its refusal surfaced here as "We couldn't load this club" - an
  // apology that reads like the club is gone, on the page a shared link opens.
  // Say what is actually required, and come back to this club after signing in.
  if (authConfirmed && !user) {
    return (
      <div className="min-h-screen pt-6">
        <EmptyState
          icon={Users}
          title="Sign in to open this club"
          description="Club pages open in the app. Sign in and we will bring you straight back to this club."
          action={
            <a
              href={`/login?redirect=${encodeURIComponent(`/clubs/${clubId}`)}`}
              className="inline-flex items-center rounded-full border border-gold/40 bg-gold/10 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.22em] text-gold"
            >
              Sign in
            </a>
          }
        />
      </div>
    );
  }

  if (isError || isSoftFallback(data)) {
    return (
      <div className="min-h-screen pt-6">
        <ErrorState
          title="Couldn't load this club"
          description="Check your connection and try again."
          action={
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                onClick={() => refetch()}
                className="inline-flex items-center rounded-full border border-gold/40 bg-gold/10 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.22em] text-gold"
              >
                Try again
              </button>
              {/* A client on an older build retries into a function id the
                  server no longer serves. Reloading is the only action that
                  can work then, so it is offered next to the retry. */}
              <button
                onClick={() => window.location.reload()}
                className="inline-flex items-center rounded-full border border-border px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.22em] text-pearl"
              >
                Reload page
              </button>
            </div>
          }
        />
      </div>
    );
  }

  if (!data?.club) {
    // This branch is reached when the read RESOLVED without a club, which is
    // not the same as the club not existing: a cold start or a race can resolve
    // empty. It used to say "Club not found - it may have been removed", which
    // is a failed read presented as absence (Constitution Principle V) and left
    // the visitor nothing to do but leave. Offer the retry, and say both
    // possibilities honestly.
    return (
      <div className="min-h-screen pt-6">
        <EmptyState
          icon={Users}
          title="We couldn't load this club"
          description="It may not exist, or the page may have failed to load. Try again before assuming it is gone."
          action={
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                onClick={() => refetch()}
                className="inline-flex items-center rounded-full border border-gold/40 bg-gold/10 px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.22em] text-gold"
              >
                Try again
              </button>
              <Link
                to="/clubs"
                className="inline-flex items-center rounded-full border border-border bg-card px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.22em] text-mist"
              >
                Back to clubs
              </Link>
            </div>
          }
        />
      </div>
    );
  }

  const c: any = data.club;
  const authority: Authority = (data as any).authority ?? legacyAuthority(data.meRole ?? null);
  const isIndeterminate = authority === "indeterminate";
  const isAdmin = canManageClub(authority);
  const isMember = isClubMember(authority);
  const isOwner = authority === "owner";
  const isHub = (((c as any).listing_kind ?? "directory") as string) !== "community";
  const hasPaidPlans = !isHub && (data.plans ?? []).length > 0;
  const joinPolicy = ((c as any).join_policy ?? "open") as "open" | "request" | "closed";
  const isClosed = joinPolicy === "closed" || (c as any).is_recruiting === false;
  const needsRequest = !isClosed && joinPolicy === "request";

  async function toggleMembership() {
    if (busy) return;
    // hub-guarded: only a real community club that sells membership opens the fee sheet
    if (!isMember && hasPaidPlans) {
      setFeeSheetOpen(true);
      return;
    }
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
      refreshJoinState();
      qc.invalidateQueries({ queryKey: ["my-clubs"] });
    } catch (e: any) {
      toast.error(e?.message ?? "Action failed");
    } finally {
      setBusy(false);
    }
  }

  async function submitAnnouncement(title: string, body: string) {
    setBusy(true);
    try {
      await postAnn({
        data: { clubId: c.id, title, body: body || undefined },
      });
      qc.invalidateQueries({ queryKey: ["club", clubId] });
      toast.success("Announcement posted");
    } catch (e: any) {
      toast.error(e?.message ?? "Failed");
    } finally {
      setBusy(false);
    }
  }

  async function removeAnnouncement(id: string) {
    setBusy(true);
    try {
      // deleteAnnouncement validates `{ id }` — a mismatched key fails
      // closed at the validator and the announcement silently survives.
      await delAnn({ data: { id } });
      qc.invalidateQueries({ queryKey: ["club", clubId] });
      toast.success("Announcement deleted");
    } catch (e: any) {
      toast.error(e?.message ?? "Failed");
    } finally {
      setBusy(false);
    }
  }

  const sections = (data as any).sections ?? {};
  const reasons = (data as any).sectionReasons ?? {};

  // Read the live/unshipped split as DATA from the canonical definitions
  // (FR-017) — never guessed at render time.
  const isUnshipped = (id: string) =>
    CLUB_SECTIONS.find((s) => s.id === id)?.source === "unshipped";

  /**
   * Compose the per-slot state with club-sections.ts outputs. The order module
   * decided which slot and where; the captured read results decide what state
   * the slot is in (data-model, Part 1). A failed club-level read leaves every
   * slot hidden — never rendered from fabricated data (Principle V).
   */
  const slotState = (
    id: string,
  ): { state: SectionState | "hidden"; reason: UnavailableReason | null } => {
    if (!data) return { state: "hidden", reason: null };
    if (id === "about_membership") {
      return { state: "ready", reason: null };
    }
    if (id === "history_achievements") {
      // The honours read is live but the section is declared unshipped, so a
      // failed or blocked read must read as "not available yet". It used to
      // render a red failure with a RETRY that could never succeed, because the
      // failure was a missing GRANT on club_honours, not a transient error.
      const st = sections.honours;
      if (st === "ready") return { state: "ready", reason: null };
      return { state: "unavailable", reason: "unshipped" };
    }
    if (id === "next_session" || id === "upcoming_sessions") {
      // The fan-out keys this read "sessions". Without this mapping the slot
      // found no captured read and fell through to "unshipped", which is why a
      // club with no sessions told visitors the feature was "coming soon".
      const st = sections.sessions;
      if (st) return { state: st, reason: reasons.sessions ?? null };
      return { state: "unavailable", reason: "unshipped" };
    }
    if (id === "social") {
      // Socials load in their own query; keep their state, honest per read.
      if (sections.sponsors) {
        return { state: sections.sponsors, reason: reasons.sponsors ?? null };
      }
      return { state: "loading", reason: null };
    }
    const st = sections[id === "roster" ? "members" : id];
    if (st) return { state: st, reason: reasons[id === "roster" ? "members" : id] ?? null };
    // No captured read for this slot: live by definition, but nothing read.
    return { state: "unavailable", reason: "unshipped" };
  };

  const slots: ClubSectionSlot[] = visibleSections({ authority, detail: !!data }).map(
    (slot) => {
      const { state, reason } = slotState(slot.section.id);
      if (state === "hidden") return slot; // authority/club-level hidden from the order module
      if (state === "loading") return { ...slot, state: "loading", reason: null };
      if (state === "unavailable") {
        // A genuinely unshipped slot stays unshipped; a real read failure is
        // failed; a restricted read keeps its reason. All honest states.
        if (isUnshipped(slot.section.id) && reason !== "failed") {
          return { ...slot, state: "unavailable", reason: "unshipped" };
        }
        return { ...slot, state: "unavailable", reason: reason ?? "failed" };
      }
      return { ...slot, state, reason: null };
    },
  );

  // A club's leagues and tournaments share the Competitions renderer. Keep the
  // canonical slot order, but mount each renderer once on the Overview tab.
  const rendererKey = (sectionId: string) =>
    sectionId === "leagues" || sectionId === "tournaments" ? "competitions" : sectionId;
  const renderedSectionKeys = new Set<string>();
  const renderableSlots = slots.filter((slot) => {
    if (slot.state === "hidden") return false;
    const key = rendererKey(slot.section.id);
    if (renderedSectionKeys.has(key)) return false;
    renderedSectionKeys.add(key);
    return true;
  });

  /**
   * T041–T043 — the ONE renderer. Every section component is mounted exactly
   * here, from a canonical slot. `only` narrows a dedicated tab to its slot
   * without bypassing the shell. Hidden and unrenderable slots yield null.
   * D04: Tagged with data-action-group (explore / organize / manage).
   */
  const actionTiers = groupSectionsByActionTier(renderableSlots, authority);

  const renderSection = (slot: ClubSectionSlot, only?: string) => {
    if (only && slot.section.id !== only) return null;
    if (slot.state === "hidden") return null;
    const { id, group } = slot.section;
    const content = (() => {
      switch (id) {
      case "next_session":
        return (
          <div key={id} className="space-y-3">
            {/* The other half of the club-session link: from the club straight
                into the wizard with the club already chosen. Managers only —
                everyone else would land on a picker that refuses them. */}
            {canManageClub(authority) ? (
              <a
                href={`/sessions/new?club=${c.id}`}
                className="inline-flex min-h-11 items-center gap-2 rounded-full border border-emerald-core/40 bg-emerald-core/10 px-4 py-2 text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-glow"
              >
                <Calendar className="h-3.5 w-3.5" />
                {t("clubs.hostSession")}
              </a>
            ) : null}
          <NextSession
            key={id}
            sessions={data.sessions ?? []}
            state={slot.state === "ready" ? "ready" : (slot.state as SectionState)}
            reason={slot.reason ?? undefined}
            authority={authority}
            clubId={c.id}
            onRetry={() => refetch()}
          />
          </div>
        );
      case "leagues":
      case "tournaments":
        return (
          <Competitions
            key={id}
            clubId={c.id}
            clubName={c.name}
            tournaments={(data.tournaments as any) ?? []}
            leagues={data.leagues ?? []}
            teams={(data as any).teams ?? []}
            // Competitions renders leagues AND tournaments in one component, so it
            // must always receive both real states. Deriving them from the
            // triggering slot reported "ready" for whichever half did not trigger
            // it, which would paint a failed section as an empty one.
            tournamentsState={(sections.tournaments ?? "ready") as SectionState}
            tournamentsReason={reasons.tournaments}
            leaguesState={(sections.leagues ?? "ready") as SectionState}
            leaguesReason={reasons.leagues}
            teamsState={(sections.teams ?? "unavailable") as SectionState}
            teamsReason={reasons.teams ?? "unshipped"}
            authority={authority}
            isIlwirStaff={isIlwirStaff}
            flowCopy={{
              title: t("clubs.competitions.flowTitle"),
              body: t("clubs.competitions.flowBody"),
            }}
            onRetry={() => refetch()}
          />
        );
      case "roster":
        return (
          <Roster
            key={id}
            clubId={c.id}
            members={(data.members as any) ?? []}
            memberCount={c.member_count ?? 0}
            state={(sections.members ?? "ready") as SectionState}
            reason={reasons.members}
            authority={authority}
            onRetry={() => refetch()}
          />
        );
      case "announcements":
        return (
          <Announcements
            key={id}
            clubId={c.id}
            announcements={data.announcements ?? []}
            state={(sections.announcements ?? "ready") as SectionState}
            reason={reasons.announcements}
            authority={authority}
            busy={busy}
            onSubmitAnnouncement={submitAnnouncement}
            onDeleteAnnouncement={removeAnnouncement}
            onRetry={() => refetch()}
          />
        );
      case "rankings":
        return (
          <Rankings
            key={id}
            rankings={(data.rankings as any) ?? []}
            currentDivision={c.current_division}
            state={(sections.rankings ?? "ready") as SectionState}
            reason={reasons.rankings}
            onRetry={() => refetch()}
          />
        );
      case "social":
        return (
          <SocialLinks
            key={id}
            links={socialData?.links ?? []}
            whatsappGroups={data.whatsapp ?? []}
          />
        );
      case "club_chat":
        return (
          <ClubChatSection
            key={id}
            clubId={c.id}
            authority={authority}
            state={(sections.club_chat ?? slot.state) as SectionState}
            reason={reasons.club_chat ?? (slot.reason ?? undefined)}
            onRetry={() => refetch()}
          />
        );
      case "history_achievements":
        return (
          <ClubHistorySection
            key={id}
            honours={(data as any).honours ?? []}
            state={slotState("history_achievements").state as SectionState}
            reason={slotState("history_achievements").reason ?? "unshipped"}
            onRetry={() => refetch()}
          />
        );
      case "about_membership":
        return (
          <ClubAboutMembershipSection
            key={id}
            plans={data.plans ?? []}
            joinPolicy={joinPolicy}
            memberCount={(data as any).memberCount ?? c.member_count ?? null}
            state={(slotState("about_membership").state as SectionState) || "ready"}
            reason={slotState("about_membership").reason ?? undefined}
            onRetry={() => refetch()}
          />
        );
      // identity (1), primary_action (2) and sport_location (3) are the
      // ClubHeader hero; summary_stats (4) and upcoming_sessions (9) fold into
      // NextSession/Competitions until their dedicated components exist.
      case "identity":
      case "primary_action":
      case "sport_location":
      case "summary_stats":
      case "upcoming_sessions":
        return null;
      default:
        // crew_leadership (12) — no component yet; its slot state is
        // unavailable/unshipped and renders null here rather than a fabricated
        // placeholder (FR-017). SectionStateView renders the honest states for
        // the slots that do mount.
        return null;
    }
  })();

  if (!content) return null;
  return content;
};

  return (
    <div className="min-h-screen bg-background pb-28">
      {/* Header with crest, authority CTA, share, and banner collapsing */}
      <ClubHeader
        club={c}
        authority={authority}
        upcomingCount={(data.sessions ?? []).length}
        hasPaidPlans={hasPaidPlans}
        joinRequestStatus={
          myRequest?.request?.status === "pending"
            ? "pending"
            : myRequest?.request?.status === "approved"
            ? "approved"
            : myRequest?.request?.status === "declined"
            ? "declined"
            : null
        }
        busy={busy}
        onRetry={() => refetch()}
        onToggleMembership={toggleMembership}
        onRequestOpen={() => setAskOpen(true)}
        onWithdrawRequest={() => {
          if (myRequest?.request?.id) withdrawRequest.mutate(myRequest.request.id);
        }}
        onFeeSheetOpen={() => setFeeSheetOpen(true)}
        onClubUpdated={() => {
          refetch();
          qc.invalidateQueries({ queryKey: ["club", clubId] });
          qc.invalidateQueries({ queryKey: ["my-clubs"] });
        }}
      />

      {/* Declined join request notice */}
      {myRequest?.request?.status === "declined" && (
        <div className="mx-5 mt-3 rounded-2xl border border-border bg-card/60 p-3 text-xs text-mist">
          <p className="font-semibold text-pearl">Your request to join was declined</p>
          {(myRequest.request as any).decision_reason && (
            <p className="mt-1 text-mist">{(myRequest.request as any).decision_reason}</p>
          )}
          <p className="mt-1 text-[11px] text-mist">You can ask again if your circumstances change.</p>
        </div>
      )}

      {/* Request to join modal */}
      {askOpen && (
        <div className="mx-5 mt-3 space-y-2 rounded-2xl border border-border bg-card/60 p-3">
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

      {/* Who runs this club, on every tab. Roles and counts without a name is
          what made this page read as a placeholder next to Strava or Reclub. */}
      {!isHub ? <Organiser organiser={(data as any)?.organiser} /> : null}

      {/* Navigation Tabs — a real tablist. These were plain buttons with
          aria-pressed, so assistive tech announced seven unrelated toggle buttons
          instead of one set of sections, and arrow keys did nothing. Roving
          tabindex keeps the group a single stop in the tab order, per the WAI-ARIA
          tabs pattern. */}
      <div
        role="tablist"
        aria-label="Club sections"
        onKeyDown={(e) => {
          if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(e.key)) return;
          e.preventDefault();
          const i = visibleTabs.indexOf(tab);
          const last = visibleTabs.length - 1;
          const next =
            e.key === "ArrowRight"
              ? (i + 1) % visibleTabs.length
              : e.key === "ArrowLeft"
                ? (i - 1 + visibleTabs.length) % visibleTabs.length
                : e.key === "Home"
                  ? 0
                  : last;
          setTab(visibleTabs[next]);
          const buttons = e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]');
          buttons[next]?.focus();
          buttons[next]?.scrollIntoView?.({ block: "nearest", inline: "center" });
        }}
        className="mt-5 flex flex-wrap gap-2 px-5 pb-1 sm:flex-nowrap sm:overflow-x-auto sm:scroll-smooth [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {visibleTabs.map((t) => (
          <button
            key={t}
            id={`club-tab-${t}`}
            role="tab"
            aria-selected={tab === t}
            aria-controls={`club-tabpanel-${t}`}
            tabIndex={tab === t ? 0 : -1}
            onClick={(event) => {
              setTab(t);
              event.currentTarget.scrollIntoView?.({ block: "nearest", inline: "center" });
            }}
            className={`min-h-11 shrink-0 whitespace-nowrap rounded-full px-3.5 py-2.5 text-[11px] font-bold uppercase tracking-[0.2em] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold ${
              tab === t ? "bg-pearl text-onyx" : "border border-border bg-card text-mist"
            }`}
          >
            {t}
          </button>
        ))}
      </div>
      {/* R74: all tabs are visible as wrapped rows at mobile widths. No
          misleading "swipe" hint or clipped About tab below 640px. */}

      {/* Section Content */}
      <div
        role="tabpanel"
        id={`club-tabpanel-${tab}`}
        aria-labelledby={`club-tab-${tab}`}
        tabIndex={0}
        className="mt-5 px-5 space-y-6"
      >
        {/* T004: Single-action return to club home from non-Overview tabs */}
        {tab !== "Overview" && (
          <button
            type="button"
            onClick={() => setTab("Overview")}
            aria-label="Back to club overview"
            className="group inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-border/80 bg-card/60 px-4 py-2.5 text-xs font-semibold text-pearl hover:border-gold/50 hover:bg-card hover:text-gold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-1 focus-visible:ring-offset-background active:scale-[0.98]"
          >
            <ArrowLeft className="h-3.5 w-3.5 transition group-hover:-translate-x-0.5" />
            Back to club overview
          </button>
        )}

        {/* Overview Tab: Community dashboard (FR-008) or Directory overview */}
        {tab === "Overview" && (
          <>
            {!isHub ? (
              <ClubActionTiersView
                actionTiers={actionTiers}
                renderSection={renderSection}
              />
            ) : (
              // Directory row overview
              <div className="space-y-4">
                <div className="flex items-center justify-between rounded-2xl border border-border bg-card p-3.5">
                  <div className="flex items-center gap-2 text-mist">
                    <Users className="h-4 w-4 text-emerald-glow" />
                    <span className="text-xs uppercase tracking-wider">Members</span>
                  </div>
                  <span className="font-bold text-pearl">{c.member_count ?? 0}</span>
                </div>
                <div className="flex items-center justify-between rounded-2xl border border-border bg-card p-3.5">
                  <div className="flex items-center gap-2 text-mist">
                    <Calendar className="h-4 w-4 text-emerald-glow" />
                    <span className="text-xs uppercase tracking-wider">Upcoming sessions</span>
                  </div>
                  <span className="font-bold text-pearl">{(data.sessions ?? []).length}</span>
                </div>
                <div className="flex items-center justify-between rounded-2xl border border-border bg-card p-3.5">
                  <div className="flex items-center gap-2 text-mist">
                    <Megaphone className="h-4 w-4 text-emerald-glow" />
                    <span className="text-xs uppercase tracking-wider">Announcements</span>
                  </div>
                  <span className="font-bold text-pearl">{(data.announcements ?? []).length}</span>
                </div>
              </div>
            )}

            {/* Sponsor Board */}
            {sponsorPills.length > 0 && (
              <div className="pt-2">
                <h3 className="mb-2 text-[10px] font-bold uppercase tracking-[0.3em] text-mist">
                  Sponsors
                </h3>
                <div className="flex flex-wrap gap-2">
                  {sponsorPills.map((s) => {
                    const label = sponsorTierLabel(s.tier);
                    const inner = (
                      <>
                        {s.logo_url ? (
                          <img src={s.logo_url} alt="" className="h-4 w-4 rounded-full object-cover" />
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
          </>
        )}

        {/* Dedicated Tabs — same canonical shell, filtered to the tab's slot */}
        {tab === "Crew" && slots.map((slot) => renderSection(slot, "roster"))}

        {tab === "Sessions" && slots.map((slot) => renderSection(slot, "next_session"))}

        {tab === "Competitions" && (
          <div className="space-y-6">
            {/* Competitions covers leagues and tournaments in a single component.
                Rendering the "leagues" slot and the "tournaments" slot both hit the
                same switch case, so the whole component mounted twice — duplicating
                "Run tournament", "Launch league" and both lists. Render whichever of
                the two slots is available, once. */}
            {(() => {
              const slot = renderableSlots.find(
                (s) => rendererKey(s.section.id) === "competitions",
              );
              return slot ? renderSection(slot) : null;
            })()}
          </div>
        )}

        {tab === "Rankings" && slots.map((slot) => renderSection(slot, "rankings"))}

        {tab === "Announcements" && slots.map((slot) => renderSection(slot, "announcements"))}

        {tab === "About" && (
          <div className="space-y-6 text-sm leading-relaxed">
            {c.description ? (
              <p className="text-pearl/90">{c.description}</p>
            ) : (
              <div className="space-y-6">
                {/* Club Identity */}
                <div className="rounded-2xl border border-border/70 bg-card/60 p-4 space-y-1.5">
                  <h3 className="text-xs font-bold uppercase tracking-[0.2em] text-gold">
                    {c.name}
                  </h3>
                  <p className="text-xs text-mist">
                    Sports community organized on ILWIR{c.region ? ` in ${c.region}` : ""}.
                  </p>
                </div>

                {/* ILWIR Community Charter: Five Pillars */}
                <div className="rounded-2xl border border-gold/30 bg-gold/5 p-5 space-y-4">
                  <div className="border-b border-gold/20 pb-3">
                    <span className="text-[10px] font-bold uppercase tracking-[0.24em] text-gold">
                      ILWIR Community Standard
                    </span>
                    <h4 className="mt-1 font-display text-base font-bold text-pearl">
                      The Five Pillars of ILWIR
                    </h4>
                    <p className="mt-1 text-xs text-mist">
                      Every club on the platform adheres to our shared ethical and competitive charter:
                    </p>
                  </div>

                  <ul className="space-y-3 text-xs">
                    <li className="flex items-start gap-2.5">
                      <span className="shrink-0 font-bold uppercase tracking-wider text-gold">1. Iman</span>
                      <span className="text-pearl/90">
                        <strong className="text-pearl">Faith &amp; Integrity</strong> — Absolute honesty, respect for truth, and fair play in victory or defeat.
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <span className="shrink-0 font-bold uppercase tracking-wider text-gold">2. Leadership</span>
                      <span className="text-pearl/90">
                        <strong className="text-pearl">Exemplary Conduct</strong> — Inspiring teammates, uplifting peers, and leading by personal discipline.
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <span className="shrink-0 font-bold uppercase tracking-wider text-gold">3. Workrate</span>
                      <span className="text-pearl/90">
                        <strong className="text-pearl">Relentless Effort</strong> — Sincere effort on every play, physical preparation, and active persistence.
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <span className="shrink-0 font-bold uppercase tracking-wider text-gold">4. Ikhlas</span>
                      <span className="text-pearl/90">
                        <strong className="text-pearl">Sincerity &amp; Humility</strong> — Competing with pure intention, sportsmanship, and mutual elevation over ego.
                      </span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <span className="shrink-0 font-bold uppercase tracking-wider text-gold">5. Respect</span>
                      <span className="text-pearl/90">
                        <strong className="text-pearl">Universal Dignity</strong> — Honouring opponents, officials, venues, and every member of our community.
                      </span>
                    </li>
                  </ul>

                  <p className="border-t border-gold/15 pt-3 text-[11px] text-mist italic">
                    Platform standard published by ILWIR. Custom manifesto pending from club leadership.
                  </p>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Membership payment sheet */}
      {hasPaidPlans && feeSheetOpen && (
        <ClubFeeJoinSheet
          clubId={c.id}
          onClose={() => setFeeSheetOpen(false)}
          onSubmitted={() => {
            setFeeSheetOpen(false);
            refreshJoinState();
            qc.invalidateQueries({ queryKey: ["my-clubs"] });
          }}
        />
      )}
    </div>
  );
}

