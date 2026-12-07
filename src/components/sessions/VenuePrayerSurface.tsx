import { useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useI18n } from "@/lib/i18n";
import { RotateCw } from "lucide-react";
import { QueryErrorBoundary } from "@/components/QueryErrorBoundary";
import { WeatherCompanion } from "@/components/sessions/WeatherCompanion";
import { PrayerAwareCallout } from "@/components/sessions/PrayerAwareCallout";
import { PlayerPrayerCard } from "@/components/sessions/PlayerPrayerCard";
import { SessionPrayerWindowPills } from "@/components/sessions/SessionPrayerWindowPills";
import { PremiumSessionMap } from "@/components/sessions/PremiumSessionMap";
import { DeferredMapMount } from "@/components/sessions/DeferredMapMount";

/**
 * 030 T020 — ONE venue, prayer and Qibla surface.
 *
 * The session-detail page used to mount up to six independent cards, each with
 * its own fetch and Retry. A single provider failure therefore produced three
 * "unavailable" messages and three Retry buttons. This surface keeps the same
 * role-gated content but presents it as one card with ONE retry control, and
 * mounts the map only when it is about to be visible.
 *
 * Role gates preserved:
 *  - weather: everyone, outdoor/indoor handled by the component itself;
 *  - prayer card: host sees the host callout, a player sees the player card —
 *    never both;
 *  - prayer windows: host or joined player only (029 T022);
 *  - map: anyone with valid coordinates.
 */
/**
 * Per-card failure surface. A render-time throw inside one card must not take
 * the venue, prayer and map cards down with it.
 */
function CardFailure({ message, tryAgainLabel, reset }: { message: string; tryAgainLabel: string; reset: () => void }) {
  return (
    <div
      role="alert"
      className="rounded-2xl border border-amber-300/25 bg-amber-300/[0.06] px-3.5 py-3"
    >
      <p className="text-[11px] leading-relaxed text-mist">{message}</p>
      <button
        type="button"
        onClick={reset}
        className="mt-1 min-h-11 text-[11px] font-semibold text-pearl underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-glow"
      >
        {tryAgainLabel}
      </button>
    </div>
  );
}

function GroupHeading({ id, children }: { id: string; children: ReactNode }) {
  return (
    <h3
      id={id}
      className="mb-2 text-[11px] font-bold uppercase tracking-[0.2em] text-gold"
    >
      {children}
    </h3>
  );
}

export type VenuePrayerSurfaceProps = {
  sessionId: string;
  viewerId: string | null;
  lat: number | null | undefined;
  lng: number | null | undefined;
  startAt: string | null | undefined;
  endAt: string | null | undefined;
  venueType: string | null | undefined;
  title: string | null;
  venueName: string | null;
  venueAddress: string | null;
  sport: string | null;
  playFormat: string | null | undefined;
  joinedCount: number | null | undefined;
  capacity: number | null | undefined;
  isHost: boolean;
  isJoinedPlayer: boolean;
  isPastSession: boolean;
  joinsLocked: boolean;
};

export function VenuePrayerSurface(props: VenuePrayerSurfaceProps) {
  const {
    sessionId,
    viewerId,
    lat,
    lng,
    startAt,
    endAt,
    venueType,
    title,
    venueName,
    venueAddress,
    sport,
    playFormat,
    joinedCount,
    capacity,
    isHost,
    isJoinedPlayer,
    isPastSession,
    joinsLocked,
  } = props;

  // One retry control remounts every child, so a provider blip is recovered
  // from one place instead of three separate buttons. `embedded` tells every
  // child to keep its honest message but drop its own Retry; the keyed wrapper
  // below remounts all children on the single Retry.
  const { t } = useI18n();
  const [retryKey, setRetryKey] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshFeedback, setRefreshFeedback] = useState<string | null>(null);
  const qc = useQueryClient();
  async function refreshConditions() {
    if (refreshing) return;
    setRefreshing(true);
    setRefreshFeedback(t("sd.vps.refreshing"));
    try {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["venue-weather"] }),
        qc.invalidateQueries({ queryKey: ["venue-aqi"] }),
        qc.invalidateQueries({ queryKey: ["venue-nearest-mosque"] }),
      ]);
      setRetryKey((n) => n + 1);
      setRefreshFeedback(t("sd.vps.refreshRequested"));
    } catch {
      setRefreshFeedback(t("sd.vps.refreshFailed"));
    } finally {
      setRefreshing(false);
    }
  }
  const showPrayer = !!startAt && !isPastSession;
  const hasCoords = lat != null && lng != null;

  return (
    <section
      className="mt-4 scroll-mb-[calc(var(--bottom-nav-h,4rem)+env(safe-area-inset-bottom)+5rem)] px-5"
      data-venue-prayer-surface
    >
      {/* Flat surface: the Matchday card already provides the frame, so no second
          bordered card around weather/prayer/map — keeps the map full-width on phones. */}
      <div>
        <div className="mb-3 flex items-center justify-between gap-2">
          <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-emerald-glow">
            {t("sd.vps.eyebrow")}
          </p>
          <button
            type="button"
            onClick={() => void refreshConditions()}
            disabled={refreshing}
            className="min-h-11 rounded-full border border-border px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-mist"
            aria-label={t("sd.vps.retryAria")}
          >
            <RotateCw className={`mr-1 inline h-3 w-3 ${refreshing ? "motion-safe:animate-spin" : ""}`} aria-hidden />
            {refreshing ? t("sd.vps.refreshingShort") : t("sd.vps.refresh")}
          </button>
        </div>

        {refreshFeedback && <p role="status" aria-live="polite" className="mb-3 text-[11px] leading-relaxed text-pearl/85">{refreshFeedback}</p>}

        <div key={retryKey} className="space-y-5">
          {!isPastSession && (
            <div role="group" aria-labelledby="vps-conditions">
            <GroupHeading id="vps-conditions">{t("sd.vps.conditions")}</GroupHeading>
            <QueryErrorBoundary fallback={(reset) => <CardFailure tryAgainLabel={t("sd.vps.tryAgain")} message={t("sd.vps.fail.weather")} reset={reset} />}>
              <WeatherCompanion
                venueType={(venueType as "indoor" | "outdoor" | null) ?? "outdoor"}
                lat={lat ?? null}
                lng={lng ?? null}
                startAt={startAt ?? null}
                embedded
              />
            </QueryErrorBoundary>
            </div>
          )}

          {showPrayer && (
            <div role="group" aria-labelledby="vps-prayer" className="space-y-3">
            <GroupHeading id="vps-prayer">{t("sd.vps.prayer")}</GroupHeading>
            {isHost ? (
              <QueryErrorBoundary
                fallback={(reset) => <CardFailure tryAgainLabel={t("sd.vps.tryAgain")} message={t("sd.vps.fail.prayerReminder")} reset={reset} />}
              >
                <PrayerAwareCallout sessionId={sessionId} isHost />
              </QueryErrorBoundary>
            ) : (
              <QueryErrorBoundary
                fallback={(reset) => <CardFailure tryAgainLabel={t("sd.vps.tryAgain")} message={t("sd.vps.fail.prayerTimes")} reset={reset} />}
              >
                <PlayerPrayerCard
                  sessionId={sessionId}
                  lat={lat ?? null}
                  lng={lng ?? null}
                  viewerId={viewerId}
                  startAt={startAt ?? null}
                  embedded
                />
              </QueryErrorBoundary>
            )}

          {showPrayer && (isHost || isJoinedPlayer) && (
            <QueryErrorBoundary
              fallback={(reset) => <CardFailure tryAgainLabel={t("sd.vps.tryAgain")} message={t("sd.vps.fail.prayerWindows")} reset={reset} />}
            >
              <SessionPrayerWindowPills
                sessionId={sessionId}
                viewerId={viewerId}
                lat={lat ?? null}
                lng={lng ?? null}
                startAt={startAt ?? null}
                endAt={endAt ?? null}
                embedded
              />
            </QueryErrorBoundary>
          )}
            </div>
          )}

          {hasCoords && (
            <div id="session-map" className="scroll-mt-24" role="group" aria-labelledby="vps-venue">
              <GroupHeading id="vps-venue">{t("sd.vps.venueGroup")}</GroupHeading>
              <DeferredMapMount
                placeholder={
                  <div
                    className="h-80 rounded-3xl border border-border bg-card/60"
                    aria-hidden
                  />
                }
              >
                <QueryErrorBoundary
                  fallback={(reset) => <CardFailure tryAgainLabel={t("sd.vps.tryAgain")} message={t("sd.vps.fail.venueMap")} reset={reset} />}
                >
                  <PremiumSessionMap
                    sessionId={sessionId}
                    lat={lat as number}
                    lng={lng as number}
                    title={title ?? ""}
                    venueName={venueName}
                    venueAddress={venueAddress}
                    sport={sport}
                    startAt={startAt ?? null}
                    endAt={endAt ?? null}
                    playFormat={playFormat ?? null}
                    joinedCount={joinedCount ?? 0}
                    capacity={capacity ?? undefined}
                    isHost={isHost}
                    joinsLocked={joinsLocked}
                    sessionEnded={isPastSession}
                    height={320}
                    embedded
                  />
                </QueryErrorBoundary>
              </DeferredMapMount>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
