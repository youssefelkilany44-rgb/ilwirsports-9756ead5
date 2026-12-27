import { useCallback, useEffect, useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  BookOpen,
  Clock,
  Compass,
  ExternalLink,
  LocateFixed,
  MapPin,
  Maximize2,
  Search,
  Sunrise as SunriseIcon,
} from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import {
  DEFAULT_PRAYER_CITY_ID,
  QUICK_PRAYER_CITY_IDS,
  cityDisplayName,
  cityShortName,
  findCityForTimezone,
  getPrayerCity,
  searchPrayerCities,
  type PrayerCity,
} from "@/lib/prayer-cities";
import { deviceTimeZone, localDateInTz } from "@/lib/time-zone";
import {
  addDaysYmd,
  formatCityDate,
  formatClockInTz,
  formatCountdownParts,
  formatWallClockTime,
  nextPrayerSlot,
  type CityPrayerKey,
  type CityPrayerSlot,
} from "@/lib/city-prayer-time";
import { tzShortName } from "@/lib/prayer-next";
import {
  getWorldwidePrayerTimes,
  type WorldwidePrayerTimes as WorldwidePrayerResult,
} from "@/lib/worldwide-prayer-times.functions";
import { QiblaCompass } from "@/components/deen/QiblaCompass";
import { QiblaFullScreen } from "@/components/deen/QiblaFullScreen";

type HubPlace = { kind: "city"; cityId: string } | { kind: "geo"; lat: number; lng: number };
type HubPrefs = { school: 0 | 1; latitudeAdjustment: 0 | 1 | 2 | 3 };

const PLACE_KEY = "ilwir-deen-hub-place";
const PREFS_KEY = "ilwir-deen-hub-prefs";
const DEFAULT_PREFS: HubPrefs = { school: 0, latitudeAdjustment: 0 };
const QURAN_LABEL_EN = "Read the Quran · Listen to Recitation";
const QURAN_LABEL_AR = "قراءة المصحف · الاستماع للتلاوة";

function readStoredPlace(): HubPlace | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(PLACE_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw);
    if (v?.kind === "city" && typeof v.cityId === "string" && getPrayerCity(v.cityId)) {
      return { kind: "city", cityId: v.cityId };
    }
    if (v?.kind === "geo" && typeof v.lat === "number" && typeof v.lng === "number") {
      return { kind: "geo", lat: v.lat, lng: v.lng };
    }
  } catch {
    /* Storage can be unavailable. */
  }
  return null;
}

function readStoredPrefs(): HubPrefs {
  if (typeof window === "undefined") return DEFAULT_PREFS;
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const v = JSON.parse(raw);
    const school = v?.school === 1 ? 1 : 0;
    const adj = v?.latitudeAdjustment === 1 || v?.latitudeAdjustment === 2 || v?.latitudeAdjustment === 3 ? (v.latitudeAdjustment as 1 | 2 | 3) : 0;
    return { school, latitudeAdjustment: adj };
  } catch {
    return DEFAULT_PREFS;
  }
}

type HubPlaceState = {
  hydrated: boolean;
  place: HubPlace | null;
  setPlace: Dispatch<SetStateAction<HubPlace | null>>;
  prefs: HubPrefs;
  setPrefs: Dispatch<SetStateAction<HubPrefs>>;
  city: PrayerCity | null;
  coords: { lat: number; lng: number } | null;
  tzHint: string | null;
  geoBusy: boolean;
  geoError: "denied" | "unavailable" | null;
  requestLocation: () => void;
};

function useHubPlace(): HubPlaceState {
  const [hydrated, setHydrated] = useState(false);
  const [place, setPlace] = useState<HubPlace | null>(null);
  const [prefs, setPrefs] = useState<HubPrefs>(DEFAULT_PREFS);
  const [geoBusy, setGeoBusy] = useState(false);
  const [geoError, setGeoError] = useState<"denied" | "unavailable" | null>(null);

  useEffect(() => {
    const stored = readStoredPlace();
    const tz = deviceTimeZone();
    const fallback = (tz && findCityForTimezone(tz)) || getPrayerCity(DEFAULT_PRAYER_CITY_ID);
    setPlace(stored ?? (fallback ? { kind: "city", cityId: fallback.id } : null));
    setPrefs(readStoredPrefs());
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated || !place) return;
    try {
      window.localStorage.setItem(PLACE_KEY, JSON.stringify(place));
    } catch {
      /* ignore */
    }
  }, [hydrated, place]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      /* ignore */
    }
  }, [hydrated, prefs]);

  const city = place?.kind === "city" ? getPrayerCity(place.cityId) : null;
  const lat = place?.kind === "geo" ? place.lat : city?.lat ?? null;
  const lng = place?.kind === "geo" ? place.lng : city?.lng ?? null;
  const tzHint = city?.timezone ?? (place?.kind === "geo" ? deviceTimeZone() : null);
  const coords = lat != null && lng != null ? { lat, lng } : null;

  const requestLocation = useCallback(() => {
    setGeoError(null);
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGeoError("unavailable");
      return;
    }
    setGeoBusy(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeoBusy(false);
        setPlace({ kind: "geo", lat: pos.coords.latitude, lng: pos.coords.longitude });
      },
      (err) => {
        setGeoBusy(false);
        setGeoError(err && err.code === 1 ? "denied" : "unavailable");
      },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 600000 },
    );
  }, []);

  return { hydrated, place, setPlace, prefs, setPrefs, city, coords, tzHint, geoBusy, geoError, requestLocation };
}

export function DeenHubNav() {
  const { t } = useI18n();
  const base =
    "flex min-h-14 items-center justify-center gap-2 rounded-2xl px-3 py-3 text-center text-[12px] font-bold uppercase tracking-[0.14em] transition active:scale-[0.98]";
  return (
    <nav
      aria-label={t("deen.hub.navLabel")}
      data-testid="deen-hub-nav"
      className="grid grid-cols-1 gap-2 sm:grid-cols-3"
    >
      <a href="#deen-prayer-times" className={cn(base, "bg-gradient-emerald text-primary-foreground shadow-emerald-soft")}>
        <Clock className="h-4 w-4" aria-hidden /> {t("deen.hub.nav.prayerTimes")}
      </a>
      <a href="#deen-qibla" className={cn(base, "border border-gold/50 bg-gold/15 text-gold-ink")}>
        <Compass className="h-4 w-4" aria-hidden /> {t("deen.hub.nav.findQibla")}
      </a>
      <a
        href="https://quran.com/"
        target="_blank"
        rel="noopener noreferrer"
        className={cn(base, "border border-emerald-core/40 bg-card text-pearl")}
      >
        <BookOpen className="h-4 w-4" aria-hidden /> {t("deen.hub.nav.readQuran")}
        <ExternalLink className="h-3 w-3" aria-hidden />
      </a>
    </nav>
  );
}

export function DeenHubSections({ mode = "public" }: { mode?: "public" | "member" }) {
  const hub = useHubPlace();
  return (
    <div className="mx-5 mt-5 space-y-5" data-testid="deen-hub-sections" data-mode={mode}>
      <WorldwidePrayerTimes hub={hub} />
      <QiblaSection hub={hub} />
      <QuranSection />
    </div>
  );
}

function WorldwidePrayerTimes({ hub }: { hub: HubPlaceState }) {
  const { t, locale } = useI18n();
  const getTimes = useServerFn(getWorldwidePrayerTimes);
  const { hydrated, place, setPlace, prefs, setPrefs, city, coords, tzHint, geoBusy, geoError, requestLocation } = hub;
  const [search, setSearch] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const lat = coords?.lat ?? null;
  const lng = coords?.lng ?? null;
  const clockTz = tzHint ?? "UTC";
  const dayKey = useMemo(() => {
    try {
      return localDateInTz(new Date(nowMs), clockTz);
    } catch {
      return "";
    }
  }, [nowMs, clockTz]);

  const timesQuery = useQuery({
    queryKey: ["worldwide-prayer-times", lat, lng, clockTz, dayKey, prefs.school, prefs.latitudeAdjustment],
    enabled: hydrated && lat != null && lng != null,
    queryFn: async () => {
      const res = await getTimes({
        data: {
          lat: lat as number,
          lng: lng as number,
          timezone: tzHint ?? undefined,
          school: prefs.school,
          latitudeAdjustment: prefs.latitudeAdjustment,
        },
      } as any);
      return res as unknown as WorldwidePrayerResult;
    },
    staleTime: 15 * 60 * 1000,
    retry: 1,
    throwOnError: false,
  });

  const result = timesQuery.data;
  const tz = result?.timezone ?? tzHint ?? "UTC";
  const today: CityPrayerSlot[] = result?.prayers ?? [];
  const nextToday = result ? nextPrayerSlot({ nowMs, tz, todayDate: result.date, today }) : null;
  const needTomorrow = !!result && !nextToday && !timesQuery.isLoading;
  const tomorrowYmd = result ? addDaysYmd(result.date, 1) : null;

  const tomorrowQuery = useQuery({
    queryKey: ["worldwide-prayer-times-tomorrow", lat, lng, tomorrowYmd, tz, prefs.school, prefs.latitudeAdjustment],
    enabled: hydrated && needTomorrow && lat != null && lng != null && !!tomorrowYmd,
    queryFn: async () => {
      const res = await getTimes({
        data: {
          lat: lat as number,
          lng: lng as number,
          date: tomorrowYmd as string,
          timezone: tz,
          school: prefs.school,
          latitudeAdjustment: prefs.latitudeAdjustment,
        },
      } as any);
      return res as unknown as WorldwidePrayerResult;
    },
    staleTime: 15 * 60 * 1000,
    retry: 1,
    throwOnError: false,
  });

  const tomorrowFajr = tomorrowQuery.data?.prayers.find((p) => p.key === "fajr");
  const next =
    nextToday ??
    (tomorrowYmd && tomorrowFajr
      ? nextPrayerSlot({
          nowMs,
          tz,
          todayDate: tomorrowYmd,
          today: [],
          tomorrowFajr: { date: tomorrowYmd, time: tomorrowFajr.time },
        })
      : null);

  const remainingMs = next ? Math.max(0, next.atMs - nowMs) : 0;
  const cd = formatCountdownParts(remainingMs);
  const countdownText =
    cd.h > 0
      ? t("deen.hub.countdown.hm", { h: cd.h, m: cd.m })
      : cd.m > 0
        ? t("deen.hub.countdown.ms", { m: cd.m, s: cd.s })
        : t("deen.hub.countdown.s", { s: cd.s });

  const searchResults = useMemo(() => (search.trim() ? searchPrayerCities(search, 8) : []), [search]);
  const pickCity = (c: PrayerCity) => {
    setPlace({ kind: "city", cityId: c.id });
    setSearch("");
    setSearchOpen(false);
  };
  const prayerLabel = (key: CityPrayerKey) => t(`deen.hub.prayer.${key}`);
  const selectedLabel =
    place?.kind === "geo"
      ? t("deen.hub.myLocation")
      : city
        ? cityDisplayName(city, locale)
        : "";
  const shortTz = result?.timezone ? tzShortName(result.timezone, new Date(nowMs)) : "";

  return (
    <section
      id="deen-prayer-times"
      data-testid="deen-prayer-times"
      className="scroll-mt-24 rounded-3xl border border-gold/25 bg-card p-5 shadow-elegant"
    >
      <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-gold">
        {t("deen.hub.section.prayerEyebrow")}
      </p>
      <h2 className="mt-1 font-display text-xl font-bold text-pearl">{t("deen.hub.section.prayerTitle")}</h2>
      <p className="mt-1 text-[12px] text-mist">{t("deen.hub.section.prayerSubtitle")}</p>

      <div className="mt-4 flex flex-col gap-2">
        <label htmlFor="deen-city-search" className="text-[11px] font-semibold uppercase tracking-[0.18em] text-mist">
          {t("deen.hub.search.label")}
        </label>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-mist" aria-hidden />
          <input
            id="deen-city-search"
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setSearchOpen(true);
            }}
            onFocus={() => setSearchOpen(true)}
            placeholder={t("deen.hub.search.placeholder")}
            autoComplete="off"
            className="input min-h-11 w-full pl-9"
          />
        </div>
        {(searchOpen || search.trim().length > 0) && (
          <div className="rounded-2xl border border-border bg-onyx/40 p-2" data-testid="deen-city-results">
            {search.trim().length === 0 ? (
              <p className="px-2 py-1 text-[11px] text-mist">{t("deen.hub.search.hint")}</p>
            ) : searchResults.length === 0 ? (
              <p className="px-2 py-1 text-[11px] text-mist" role="status">
                {t("deen.hub.search.empty", { query: search.trim() })}
              </p>
            ) : (
              <ul className="space-y-1">
                {searchResults.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => pickCity(c)}
                      className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-[13px] text-pearl hover:bg-card"
                    >
                      <span>{cityDisplayName(c, locale)}</span>
                      {place?.kind === "city" && place.cityId === c.id ? (
                        <span className="text-[10px] text-gold-ink">{t("deen.hub.selected")}</span>
                      ) : null}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={requestLocation}
            disabled={geoBusy}
            data-testid="deen-use-location"
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-gradient-emerald px-4 py-2 text-[11px] font-bold uppercase tracking-[0.18em] text-primary-foreground shadow-emerald-soft disabled:opacity-60"
          >
            <LocateFixed className="h-4 w-4" aria-hidden />
            {geoBusy ? t("deen.hub.locating") : t("deen.hub.useMyLocation")}
          </button>
          <span className="text-[11px] text-mist">{t("deen.hub.quickPick")}:</span>
          {QUICK_PRAYER_CITY_IDS.map((id) => {
            const c = getPrayerCity(id);
            if (!c) return null;
            const active = place?.kind === "city" && place.cityId === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => pickCity(c)}
                aria-pressed={active}
                className={cn(
                  "min-h-11 rounded-full border px-3 text-[11px] font-semibold",
                  active
                    ? "border-gold/60 bg-gold/20 text-gold-ink"
                    : "border-border bg-onyx/40 text-mist hover:text-pearl",
                )}
              >
                {cityShortName(c, locale)}
              </button>
            );
          })}
        </div>
        {geoError && (
          <p role="alert" className="text-[11px] text-destructive">
            {t(geoError === "denied" ? "deen.hub.locationDenied" : "deen.hub.locationUnavailable")}
          </p>
        )}
      </div>

      <div className="mt-4 rounded-2xl border border-gold/25 bg-onyx/30 p-3.5" data-testid="deen-place-summary">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-sm font-bold text-pearl">
            <MapPin className="h-3.5 w-3.5 text-gold" aria-hidden />
            {selectedLabel || t("deen.hub.chooseCity")}
          </p>
          {result && (
            <p className="text-[11px] text-mist">
              {t("deen.hub.localTime")}:{" "}
              <span className="font-semibold tabular-nums text-pearl">{formatClockInTz(nowMs, tz, locale)}</span>
            </p>
          )}
        </div>
        {result && (
          <p className="mt-1 text-[11px] text-mist">
            {formatCityDate(result.date, tz, locale)} · {t("deen.hub.timezone")}:{" "}
            <span className="text-pearl">{tz}</span>
            {shortTz ? ` (${shortTz})` : ""}
          </p>
        )}
      </div>

      {!hydrated || timesQuery.isLoading ? (
        <div role="status" className="mt-4 space-y-2" data-testid="deen-prayer-loading">
          <p className="text-[11px] text-mist">{t("deen.hub.loading")}</p>
          <div className="grid grid-cols-5 gap-2">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="h-16 animate-pulse rounded-xl bg-onyx/50" />
            ))}
          </div>
        </div>
      ) : timesQuery.isError || !result ? (
        <div role="alert" className="mt-4 rounded-2xl border border-destructive/40 bg-destructive/10 p-3 text-center">
          <p className="text-[12px] font-semibold text-destructive">{t("deen.hub.error")}</p>
          <button
            type="button"
            onClick={() => void timesQuery.refetch()}
            className="mt-2 min-h-11 rounded-full border border-destructive/40 px-4 text-[11px] font-bold uppercase tracking-[0.18em] text-destructive"
          >
            {t("deen.hub.retry")}
          </button>
        </div>
      ) : (
        <>
          <div className="mt-4 rounded-2xl border border-gold/40 bg-gold/10 p-3.5" data-testid="deen-next-prayer">
            <p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-gold-ink">
              {t("deen.hub.nextPrayer")}
            </p>
            <p className="mt-1 font-display text-lg font-bold text-pearl">
              {next ? (
                <>
                  {prayerLabel(next.key)} · {formatWallClockTime(next.time, locale)}{" "}
                  <span className="text-gold-ink">· {t("deen.hub.nextIn", { time: countdownText })}</span>
                </>
              ) : (
                t("deen.hub.nextUnavailable")
              )}
            </p>
          </div>

          <div className="mt-4 grid grid-cols-5 gap-1.5" data-testid="deen-five-prayers">
            {result.prayers.map((p) => {
              const isNext = next?.key === p.key && !next.isTomorrow;
              return (
                <div
                  key={p.key}
                  data-testid={`deen-prayer-${p.key}`}
                  data-next={isNext ? "true" : undefined}
                  className={cn(
                    "flex flex-col items-center gap-0.5 rounded-xl border px-1 py-2.5",
                    isNext ? "border-gold bg-gold/15" : "border-border bg-onyx/40",
                  )}
                >
                  <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-mist">
                    {prayerLabel(p.key)}
                  </span>
                  <span className="text-[12px] font-semibold tabular-nums text-pearl">
                    {formatWallClockTime(p.time, locale)}
                  </span>
                </div>
              );
            })}
          </div>

          {result.sunrise && (
            <div
              className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-onyx/30 px-3 py-2"
              data-testid="deen-sunrise"
            >
              <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-pearl">
                <SunriseIcon className="h-3.5 w-3.5 text-gold" aria-hidden /> {t("deen.hub.sunrise")} ·{" "}
                {formatWallClockTime(result.sunrise, locale)}
              </span>
              <span className="text-[11px] text-mist">{t("deen.hub.sunriseNote")}</span>
            </div>
          )}

          <div className="mt-4 space-y-1.5 text-[11px] text-mist" data-testid="deen-prayer-source">
            <p>
              {t("deen.hub.method")}: <span className="text-pearl">{result.methodName}</span>
            </p>
            <p>
              {t("deen.hub.source")}: <span className="text-pearl">{result.sourceLabel}</span>{" "}
              <a
                href={result.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-2 hover:text-pearl"
              >
                {t("deen.hub.sourceLink")}
              </a>
            </p>
            <p
              className={cn(
                "inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.14em]",
                result.authority === "official"
                  ? "border-emerald-core/50 bg-emerald-core/15 text-emerald-glow"
                  : "border-border bg-onyx/40 text-mist",
              )}
            >
              {t(result.authority === "official" ? "deen.hub.badgeOfficial" : "deen.hub.badgeCalculated")}
            </p>
            {result.estimated && (
              <p role="status" className="text-amber-300">
                {t("deen.hub.estimated")}
              </p>
            )}
            <p>{t(result.authority === "official" ? "deen.hub.jakimNote" : "deen.hub.aladhanNote")}</p>
          </div>
        </>
      )}

      <details className="mt-4 rounded-2xl border border-border bg-onyx/30 p-3.5" data-testid="deen-prayer-settings">
        <summary className="min-h-11 cursor-pointer text-[12px] font-bold text-pearl">
          {t("deen.hub.settings.title")}
        </summary>
        <div className="mt-3 space-y-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-mist">
              {t("deen.hub.settings.asr")}
            </p>
            <div className="mt-1.5 flex flex-wrap gap-2">
              <button
                type="button"
                aria-pressed={prefs.school === 0}
                onClick={() => setPrefs((p) => ({ ...p, school: 0 }))}
                className={cn(
                  "min-h-11 rounded-full border px-3 text-[11px] font-semibold",
                  prefs.school === 0 ? "border-gold/60 bg-gold/20 text-gold-ink" : "border-border text-mist",
                )}
              >
                {t("deen.hub.settings.asrStandard")}
              </button>
              <button
                type="button"
                aria-pressed={prefs.school === 1}
                onClick={() => setPrefs((p) => ({ ...p, school: 1 }))}
                className={cn(
                  "min-h-11 rounded-full border px-3 text-[11px] font-semibold",
                  prefs.school === 1 ? "border-gold/60 bg-gold/20 text-gold-ink" : "border-border text-mist",
                )}
              >
                {t("deen.hub.settings.asrHanafi")}
              </button>
            </div>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-mist">
              {t("deen.hub.settings.highLatitude")}
            </p>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {(
                [
                  [0, "none"],
                  [1, "middle"],
                  [2, "seventh"],
                  [3, "angle"],
                ] as const
              ).map(([value, key]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={prefs.latitudeAdjustment === value}
                  onClick={() => setPrefs((p) => ({ ...p, latitudeAdjustment: value }))}
                  className={cn(
                    "min-h-11 rounded-full border px-3 text-[11px] font-semibold",
                    prefs.latitudeAdjustment === value
                      ? "border-gold/60 bg-gold/20 text-gold-ink"
                      : "border-border text-mist",
                  )}
                >
                  {t(`deen.hub.settings.highLatitude.${key}`)}
                </button>
              ))}
            </div>
          </div>
          <p className="text-[11px] leading-relaxed text-mist">{t("deen.hub.settings.prefsNote")}</p>
        </div>
      </details>
    </section>
  );
}

function QiblaSection({ hub }: { hub: HubPlaceState }) {
  const { t, locale } = useI18n();
  const [full, setFull] = useState(false);
  return (
    <section
      id="deen-qibla"
      data-testid="deen-qibla"
      className="scroll-mt-24 rounded-3xl border border-gold/25 bg-card p-5 shadow-elegant"
    >
      <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-gold">
        {t("deen.hub.section.qiblaEyebrow")}
      </p>
      <h2 className="mt-1 font-display text-xl font-bold text-pearl">{t("deen.hub.section.qiblaTitle")}</h2>
      <p className="mt-1 text-[12px] text-mist">{t("deen.hub.section.qiblaSubtitle")}</p>

      <div className="mt-4 flex flex-col gap-2">
        <a
          href="https://qiblafinder.withgoogle.com/"
          target="_blank"
          rel="noopener noreferrer"
          data-testid="deen-google-qibla"
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-gradient-emerald px-4 py-3 text-[12px] font-bold uppercase tracking-[0.14em] text-primary-foreground shadow-emerald-soft"
        >
          <Compass className="h-4 w-4" aria-hidden /> {t("deen.hub.qibla.openGoogle")}
          <ExternalLink className="h-3.5 w-3.5" aria-hidden />
        </a>
        <p className="text-[11px] text-mist">{t("deen.hub.qibla.googleNote")}</p>
      </div>

      <div className="mt-4">
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-mist">
            {t("deen.hub.qibla.inApp")}
          </p>
          <button
            type="button"
            onClick={() => setFull(true)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-gold/40 bg-gold/15 px-4 text-[10px] font-bold uppercase tracking-[0.2em] text-gold-ink"
          >
            <Maximize2 className="h-3.5 w-3.5" aria-hidden /> {t("deen.hub.qibla.fullScreen")}
          </button>
        </div>
        <QiblaCompass coords={hub.coords} onRequestLocation={hub.requestLocation} />
        <QiblaFullScreen
          open={full}
          onClose={() => setFull(false)}
          coords={hub.coords}
          onRequestLocation={hub.requestLocation}
        />
      </div>
      {hub.city ? (
        <p className="mt-2 text-[11px] text-mist">
          {t("deen.hub.qibla.cityFallback", { city: cityDisplayName(hub.city, locale) })}
        </p>
      ) : null}
      <p className="mt-2 text-[11px] leading-relaxed text-mist">{t("deen.hub.qibla.calibration")}</p>
    </section>
  );
}

function QuranSection() {
  const { t, locale } = useI18n();
  const primary =
    locale === "ar" ? QURAN_LABEL_AR : locale === "en" ? QURAN_LABEL_EN : t("deen.hub.quran.cardTitle");
  const secondary = locale === "ar" ? QURAN_LABEL_EN : QURAN_LABEL_AR;
  return (
    <section
      id="deen-quran"
      data-testid="deen-quran"
      className="scroll-mt-24 rounded-3xl border border-gold/25 bg-card p-5 shadow-elegant"
    >
      <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-gold">
        {t("deen.hub.section.quranEyebrow")}
      </p>
      <h2 className="mt-1 font-display text-xl font-bold text-pearl">{t("deen.hub.section.quranTitle")}</h2>
      <p className="mt-1 text-[12px] text-mist">{t("deen.hub.section.quranSubtitle")}</p>
      <a
        href="https://quran.com/"
        target="_blank"
        rel="noopener noreferrer"
        data-testid="deen-quran-card"
        className="mt-4 flex min-h-16 flex-col gap-1 rounded-2xl border border-emerald-core/40 bg-onyx/40 p-4 transition hover:border-gold/50 active:scale-[0.99]"
      >
        <span className="flex items-center gap-2 font-display text-base font-bold text-pearl">
          <BookOpen className="h-4 w-4 text-emerald-glow" aria-hidden /> {primary}
          <ExternalLink className="h-3.5 w-3.5 text-mist" aria-hidden />
        </span>
        <span dir="rtl" lang="ar" className="font-arabic text-base leading-relaxed text-gold-ink">
          {secondary}
        </span>
        <span className="mt-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-mist">
          {t("deen.hub.quran.open")} →
        </span>
      </a>
      <p className="mt-2 text-[11px] leading-relaxed text-mist">{t("deen.hub.quran.note")}</p>
    </section>
  );
}
