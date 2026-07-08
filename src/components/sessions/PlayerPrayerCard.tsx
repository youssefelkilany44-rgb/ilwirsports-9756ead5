/**
 * PlayerPrayerCard — player-facing prayer + nearest-mosque guidance for
 * session detail. Honest data only:
 *  - Prayer near kickoff comes from `getVenuePrayerContext` (real
 *    JAKIM/MUIS/Diyanet/AlAdhan chain via prayer-times.functions.ts).
 *  - Nearest mosque comes from OpenStreetMap Overpass (`getNearestMosque`).
 *  - We never fabricate a venue prayer space; if the venue payload doesn't
 *    include a proven prayer-area tag, we simply omit that line.
 */
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, MapPin, Moon } from "lucide-react";
import {
  getVenuePrayerContext,
  type VenuePrayerContext,
} from "@/lib/rsvp.functions";
import {
  getNearestMosque,
  type NearestMosqueResult,
} from "@/lib/nearest-mosque.functions";
import { to12h } from "@/lib/prayer-next";

function formatDistance(m: number): string {
  if (m < 950) return `${m} m away`;
  return `${(m / 1000).toFixed(1)} km away`;
}

export function PlayerPrayerCard({
  sessionId,
  lat,
  lng,
  venueHasPrayerSpace,
}: {
  sessionId: string;
  lat: number | null | undefined;
  lng: number | null | undefined;
  /** Only pass `true` when the venue payload proves it (e.g. a real
   *  `prayer_area` / `has_musallah` field). Otherwise leave undefined. */
  venueHasPrayerSpace?: boolean;
}) {
  const fetchPrayer = useServerFn(getVenuePrayerContext);
  const fetchMosque = useServerFn(getNearestMosque);
  const [prayer, setPrayer] = useState<VenuePrayerContext | null>(null);
  const [prayerLoading, setPrayerLoading] = useState(true);
  const [mosque, setMosque] = useState<NearestMosqueResult | null>(null);
  const [mosqueLoading, setMosqueLoading] = useState<boolean>(
    typeof lat === "number" && typeof lng === "number",
  );

  useEffect(() => {
    let cancelled = false;
    fetchPrayer({ data: { session_id: sessionId } })
      .then((c) => !cancelled && setPrayer(c))
      .catch(() => !cancelled && setPrayer(null))
      .finally(() => !cancelled && setPrayerLoading(false));
    return () => {
      cancelled = true;
    };
  }, [fetchPrayer, sessionId]);

  useEffect(() => {
    if (typeof lat !== "number" || typeof lng !== "number") {
      setMosqueLoading(false);
      return;
    }
    let cancelled = false;
    fetchMosque({ data: { lat, lng } })
      .then((r) => !cancelled && setMosque(r))
      .catch(() => !cancelled && setMosque({ found: false, reason: "unavailable" }))
      .finally(() => !cancelled && setMosqueLoading(false));
    return () => {
      cancelled = true;
    };
  }, [fetchMosque, lat, lng]);

  const hasPrayerLine =
    !!prayer?.before_kickoff && !!prayer?.label && !!prayer?.time;
  const showPrayerBlock = prayerLoading || hasPrayerLine;
  const showMosqueBlock =
    (typeof lat === "number" && typeof lng === "number") || mosque !== null;

  if (!showPrayerBlock && !showMosqueBlock && !venueHasPrayerSpace) return null;

  return (
    <section
      aria-label="Prayer guidance for this session"
      className="rounded-3xl border border-indigo-400/25 bg-indigo-500/5 p-4"
    >
      <header className="flex items-center gap-2">
        <Moon className="h-4 w-4 text-indigo-200" aria-hidden />
        <h3 className="font-display text-sm font-bold text-pearl">
          Prayer &amp; nearest mosque
        </h3>
      </header>

      {showPrayerBlock && (
        <div className="mt-3 text-xs text-indigo-100/90">
          {prayerLoading ? (
            <div className="flex items-center gap-2 text-mist">
              <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:[animation:none]" aria-hidden />
              Checking prayer times near kickoff…
            </div>
          ) : hasPrayerLine ? (
            <p className="text-indigo-50">
              <span className="font-semibold">{prayer!.label}</span> at{" "}
              <span className="tabular-nums">{to12h(prayer!.time)}</span>
              {typeof prayer!.minutes_before_kickoff === "number" &&
              prayer!.minutes_before_kickoff > 0
                ? ` — about ${prayer!.minutes_before_kickoff} min before kickoff`
                : " — before kickoff"}
              . Pray before you play.
            </p>
          ) : null}
        </div>
      )}

      {venueHasPrayerSpace && (
        <p className="mt-2 text-[11px] text-indigo-100/90">
          Prayer space available at this venue.
        </p>
      )}

      {showMosqueBlock && (
        <div className="mt-3 flex items-start gap-2 text-xs text-indigo-100/90">
          <MapPin className="mt-[2px] h-3.5 w-3.5 shrink-0 text-indigo-200" aria-hidden />
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-wider text-indigo-200/70">
              Nearest mosque
            </div>
            {mosqueLoading ? (
              <div className="flex items-center gap-2 text-mist">
                <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:[animation:none]" aria-hidden />
                Searching nearby…
              </div>
            ) : mosque && mosque.found ? (
              <a
                href={mosque.osm_url}
                target="_blank"
                rel="noreferrer noopener"
                className="block text-indigo-50 hover:underline"
              >
                <span className="font-semibold break-words">{mosque.name}</span>
                <span className="ml-1 text-indigo-100/80">
                  · {formatDistance(mosque.distance_m)}
                </span>
                {mosque.address ? (
                  <div className="text-[11px] text-indigo-100/70 break-words">
                    {mosque.address}
                  </div>
                ) : null}
              </a>
            ) : (
              <p className="text-mist">No nearby mosque found yet.</p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
