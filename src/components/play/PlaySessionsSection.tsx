import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import { CalendarOff, ChevronRight } from "lucide-react";

import { PremiumSessionCard } from "@/components/cards/PremiumSessionCard";
import { HostSessionCta } from "@/components/sessions/HostSessionCta";
import { EmptyState, ErrorState } from "@/components/ui/empty-state";
import { useDiscoveryOrigin } from "@/lib/discovery-origin";
import { useI18n } from "@/lib/i18n";
import { listNearbySessions } from "@/lib/sessions.functions";

/** How many cards /play shows before the "all sessions" link. */
const PLAY_SESSION_COUNT = 4;

/** The radius this list searches, stated on the page rather than assumed. */
const PLAY_RADIUS_KM = 50;

/**
 * The games, on the page every reel and caption points at.
 *
 * Reads the same server function the /sessions list reads (listNearbySessions) with the same
 * discovery origin, so the cards carry the same occupancy, distance, host and venue badge data.
 * The row objects it returns already hold every field PremiumSessionCard reads - joined_count,
 * distance_km, host_name, host_tier, venue_badge, venue_social - so they go straight into the
 * card with no client-side derivation in between.
 *
 * Three outcomes, three different things on screen. Before this, an empty board and a failed
 * read both rendered as nothing, so the section silently vanished under its own heading and a
 * visitor could not tell "no games yet" from "this page is broken".
 *
 *   loading -> skeletons (bounded; the request settles in about 2.5s on a fast connection)
 *   error   -> ErrorState with a retry, because a failed read is not an empty board
 *   empty   -> EmptyState with the host CTA, the same copy /sessions uses
 *   rows    -> cards
 */
export function PlaySessionsSection() {
  const fetchNearby = useServerFn(listNearbySessions);
  const origin = useDiscoveryOrigin();
  const { t } = useI18n();

  const q = useQuery({
    queryKey: ["play-sessions", origin.lat, origin.lng],
    staleTime: 60_000,
    retry: 1,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const res = (await fetchNearby({
        data: {
          lat: origin.lat,
          lng: origin.lng,
          radius_km: PLAY_RADIUS_KM,
          ignore_radius: false,
          sport_id: null,
          fee: "any",
          when: "any",
          query: null,
          limit: PLAY_SESSION_COUNT + 2,
          cursor: null,
        } as any,
      })) as any;
      // listNearbySessions never throws: it answers { items, error }. Reading the
      // envelope is what lets the section tell an empty board from a broken read.
      if (res?.error) throw new Error(String(res.error));
      return Array.isArray(res?.items) ? res.items : [];
    },
  });

  const items = (q.data ?? []).slice(0, PLAY_SESSION_COUNT);

  return (
    <section aria-labelledby="play-sessions-heading" style={{ padding: "4px 16px 10px" }}>
      <div
        style={{
          display: "flex",
          alignItems: "baseline",
          justifyContent: "space-between",
          gap: 12,
          padding: "0 4px 10px",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
          <h2
            id="play-sessions-heading"
            style={{
              fontFamily: '"Space Grotesk", sans-serif',
              fontSize: "0.72rem",
              fontWeight: 700,
              letterSpacing: "0.22em",
              textTransform: "uppercase",
              color: "var(--accent)",
              margin: 0,
            }}
          >
            Next games
          </h2>
          {/* The radius, said out loud. A list that reaches 50 km must not read as "near you". */}
          <span
            style={{
              fontSize: "0.62rem",
              letterSpacing: "0.06em",
              color: "var(--muted-foreground, rgba(255,255,255,0.55))",
            }}
          >
            Within {PLAY_RADIUS_KM} km
          </span>
        </div>
        <Link
          to="/sessions"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 2,
            fontSize: "0.72rem",
            color: "var(--primary)",
            textDecoration: "none",
          }}
        >
          All sessions
          <ChevronRight size={14} />
        </Link>
      </div>

      {q.isLoading ? (
        <div style={{ display: "grid", gap: 12 }} aria-hidden>
          {[0, 1].map((i) => (
            <div
              key={i}
              className="play-shimmer"
              style={{
                position: "relative",
                overflow: "hidden",
                height: 176,
                borderRadius: 16,
                background: "rgba(255,255,255,0.04)",
                border: "1px solid rgba(255,255,255,0.08)",
              }}
            />
          ))}
        </div>
      ) : q.isError ? (
        <ErrorState
          title="Couldn't load the games"
          description="The board did not answer. Try again in a moment."
          action={
            <button
              type="button"
              onClick={() => q.refetch()}
              style={{
                minHeight: 44,
                padding: "10px 20px",
                borderRadius: 999,
                border: "none",
                background: "var(--primary)",
                color: "#000",
                fontFamily: '"Space Grotesk", sans-serif',
                fontSize: "0.68rem",
                fontWeight: 700,
                letterSpacing: "0.18em",
                textTransform: "uppercase",
                cursor: "pointer",
              }}
            >
              Try again
            </button>
          }
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={CalendarOff}
          title={t("sessions.empty.fallback.title")}
          description={t("sessions.empty.fallback.desc")}
          action={
            <HostSessionCta
              label={t("sessions.empty.fallback.cta")}
              headline={t("sessions.host.headline")}
            />
          }
        />
      ) : (
        <div style={{ display: "grid", gap: 12 }}>
          {items.map((s: any) => (
            <PremiumSessionCard key={s.id} s={s} />
          ))}
        </div>
      )}
    </section>
  );
}
