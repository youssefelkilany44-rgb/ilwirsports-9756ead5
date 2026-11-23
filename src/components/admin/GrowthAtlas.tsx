import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getAdminUsersGeo } from "@/lib/admin-users-geo.functions";
import {
  getGrowthAtlasCityDrill,
  PRIVACY_MIN_CITY_COUNT,
  SHOWCASE_MIN_CITY_COUNT,
} from "@/lib/admin-pulse.functions";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { LiveViewGlobe } from "@/components/admin/LiveViewGlobe";
import { TabGuide } from "@/components/admin/TabGuide";
import { Link } from "@tanstack/react-router";
import { Camera, EyeOff, MapPin, RefreshCw } from "lucide-react";

interface Props {
  includeInternalTest: boolean;
  onToggleInternalTest: (v: boolean) => void;
}

export function GrowthAtlas({ includeInternalTest, onToggleInternalTest }: Props) {
  const geoFn = useServerFn(getAdminUsersGeo);
  const [showcase, setShowcase] = useState(false);
  const [selectedCity, setSelectedCity] = useState<string | null>(null);

  // Showcase may never inherit the internal/test switch from Operations.
  const eligibleScope = showcase ? false : includeInternalTest;
  const q = useQuery({
    queryKey: ["admin-growth-atlas", eligibleScope, showcase],
    queryFn: () => geoFn({ data: {
      includeInternalTest: eligibleScope,
      privacyLevel: showcase ? "showcase" : "operations",
    } as any }),
    staleTime: 60_000,
  });

  const cities = q.data?.cities ?? [];
  const totals = q.data?.totals ?? ({} as any);

  const opsCities = useMemo(
    () => cities.filter((c: any) => c.count >= PRIVACY_MIN_CITY_COUNT),
    [cities],
  );
  const showcaseCities = useMemo(
    () => cities.filter((c: any) => c.count >= SHOWCASE_MIN_CITY_COUNT),
    [cities],
  );
  const hiddenOpsCities = cities.length - opsCities.length;
  const hiddenShowcaseCities = cities.length - showcaseCities.length;

  const capturedAt = q.dataUpdatedAt ? new Date(q.dataUpdatedAt).toISOString() : null;

  return (
    <div className="space-y-4">
      <TabGuide tab={showcase ? "showcase-mode" : "growth-atlas"} />

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-900/40 bg-emerald-950/30 p-3">
        <div className="flex flex-wrap items-center gap-3 text-xs text-emerald-200/80">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-900/50 px-2 py-0.5 font-medium text-emerald-100">
            <MapPin className="h-3 w-3" /> {showcase ? "Showcase Mode" : "Operations Map"}
          </span>
          <span>
            {showcase
              ? `Showcase privacy: ≥ ${SHOWCASE_MIN_CITY_COUNT} eligible real players per city`
              : `Operations privacy: ≥ ${PRIVACY_MIN_CITY_COUNT} eligible real players per city (staff aggregate view)`}
          </span>
          {capturedAt && (
            <span className="text-emerald-200/50">
              Captured {new Date(capturedAt).toLocaleString()}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {!showcase && (
            <label className="flex items-center gap-1 text-[11px] text-emerald-200/70">
              <input
                type="checkbox"
                checked={includeInternalTest}
                onChange={(e) => onToggleInternalTest(e.target.checked)}
              />
              Include internal/test
            </label>
          )}
          <Button
            size="sm"
            variant={showcase ? "default" : "outline"}
            onClick={() => setShowcase((v) => !v)}
          >
            {showcase ? <EyeOff className="mr-1 h-3 w-3" /> : <Camera className="mr-1 h-3 w-3" />}
            {showcase ? "Exit Showcase" : "Showcase Mode"}
          </Button>
          <Button size="sm" variant="outline" onClick={() => q.refetch()}>
            <RefreshCw className="mr-1 h-3 w-3" /> Refresh
          </Button>
        </div>
      </div>

      {showcase ? (
        <ShowcaseView
          totals={totals}
          cities={showcaseCities}
          hiddenCities={hiddenShowcaseCities}
          capturedAt={capturedAt}
        />
      ) : (
        <OperationsView
          totals={totals}
          cities={opsCities}
          hiddenCities={hiddenOpsCities}
          includeInternalTest={includeInternalTest}
          onOpenCity={setSelectedCity}
          loading={q.isLoading}
        />
      )}

      <CityDrillSheet
        city={selectedCity}
        includeInternalTest={includeInternalTest}
        onClose={() => setSelectedCity(null)}
      />
    </div>
  );
}

/**
 * T019 / FR-005 — an untraceable city is never pinned to a guess; it is counted
 * here instead. Hidden at zero.
 */
export function UnmappedLocationNote({ unmapped }: { unmapped: number }) {
  if (!(unmapped > 0)) return null;
  return (
    <p className="rounded-lg border border-emerald-900/40 bg-emerald-950/20 px-3 py-2 text-xs text-emerald-200/80">
      <span className="font-medium text-emerald-100">Location not available</span>
      {` — ${unmapped} eligible player${unmapped === 1 ? "" : "s"} have no traceable city and are not pinned.`}
    </p>
  );
}

function OperationsView({
  totals,
  cities,
  hiddenCities,
  includeInternalTest,
  onOpenCity,
  loading,
}: {
  totals: any;
  cities: any[];
  hiddenCities: number;
  includeInternalTest: boolean;
  onOpenCity: (c: string) => void;
  loading: boolean;
}) {
  return (
    <>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Eligible real players" value={totals.users ?? 0} />
        <Stat label="Countries" value={totals.countries ?? 0} />
        <Stat label="Online now (5m)" value={totals.onlineNow ?? 0} />
        <Stat label="Active 7d" value={totals.active7d ?? 0} />
      </div>

      <UnmappedLocationNote unmapped={totals.unmapped ?? 0} />
      <p className="text-xs leading-relaxed text-emerald-200/70">
        Emerald pins show verified city groups of at least {PRIVACY_MIN_CITY_COUNT} players.
        Gold pins show an explicitly declared country when a city is missing; they do not reveal where a player is right now.
      </p>

      <div className="rounded-xl border border-emerald-900/40 bg-emerald-950/20 p-2">
        {/* Shopify-style 360 live view: realtime shockwaves + polling feed.
            Clicking a city pin opens the same drill-down sheet as the table. */}
        <LiveViewGlobe onOpenCity={onOpenCity} minCount={PRIVACY_MIN_CITY_COUNT} includeInternalTest={includeInternalTest} />
      </div>

      <div className="rounded-xl border border-emerald-900/40 bg-emerald-950/20">
        <div className="flex items-center justify-between border-b border-emerald-900/40 px-4 py-2 text-xs uppercase tracking-wider text-emerald-200/60">
          <span>Cities (aggregate)</span>
          {hiddenCities > 0 && (
            <span className="text-amber-200/70">
              {hiddenCities} below privacy threshold — folded, not shown by name
            </span>
          )}
        </div>
        {loading && <div className="px-4 py-6 text-sm text-emerald-200/50">Loading…</div>}
        {!loading && cities.length === 0 && (
          <div className="px-4 py-8 text-center text-sm text-emerald-200/60">
            No cities meet the privacy threshold yet.
          </div>
        )}
        <ul className="divide-y divide-emerald-900/40">
          {cities
            .slice()
            .sort((a, b) => b.count - a.count)
            .slice(0, 30)
            .map((c) => (
              <li key={c.city} className="flex items-center gap-3 px-4 py-2 text-sm">
                <button
                  type="button"
                  onClick={() => onOpenCity(c.city)}
                  className="flex-1 text-left font-medium text-emerald-100 hover:underline"
                >
                  {c.city}
                </button>
                <span className="text-emerald-200/50">{c.country}</span>
                <span className="w-16 text-right tabular-nums text-emerald-100">{c.count}</span>
                <span className="w-16 text-right tabular-nums text-emerald-200/60">
                  {c.active7d}a
                </span>
                <span className="w-16 text-right tabular-nums text-emerald-200/40">
                  {c.new30d}n
                </span>
              </li>
            ))}
        </ul>
      </div>
    </>
  );
}

function ShowcaseView({
  totals,
  cities,
  hiddenCities,
  capturedAt,
}: {
  totals: any;
  cities: any[];
  hiddenCities: number;
  capturedAt: string | null;
}) {
  return (
    <div className="space-y-4 rounded-2xl border border-emerald-900/50 bg-gradient-to-b from-black via-emerald-950/30 to-black p-6 shadow-2xl">
      <div className="text-center">
        <div className="font-display text-2xl font-bold tracking-tight text-emerald-50">
          ILWIR Network Snapshot
        </div>
        <div className="mt-1 text-xs uppercase tracking-widest text-amber-300/70">
          No Ego. Just ILWIR.
        </div>
        <div className="mt-2 text-[11px] text-emerald-200/50">
          Real-player aggregate view · captured{" "}
          {capturedAt ? new Date(capturedAt).toLocaleString() : "—"} · refreshes on demand
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatBig label="Real players" value={totals.users ?? 0} />
        <StatBig label="Countries" value={totals.countries ?? 0} />
        <StatBig label="Cities" value={cities.length} />
        <StatBig label="Active 7d" value={totals.active7d ?? 0} />
      </div>

      <div className="rounded-xl border border-emerald-900/40 bg-black/40 p-2">
        <LiveViewGlobe minCount={SHOWCASE_MIN_CITY_COUNT} includeInternalTest={false} showcase />
      </div>

      <p className="text-center text-[10px] text-emerald-200/40">
        Identities, exact timestamps, internal/test and orphaned accounts are hidden in Showcase
        Mode.
        {hiddenCities > 0
          ? ` ${hiddenCities} city name${hiddenCities === 1 ? "" : "s"} below the ≥ ${SHOWCASE_MIN_CITY_COUNT} showcase threshold are bucketed into aggregate totals only.`
          : ""}
      </p>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border border-emerald-900/40 bg-emerald-950/30 px-3 py-2">
      <div className="text-[10px] uppercase tracking-wider text-emerald-200/50">{label}</div>
      <div className="mt-0.5 text-lg font-semibold tabular-nums text-emerald-50">{value}</div>
    </div>
  );
}
function StatBig({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-emerald-800/50 bg-emerald-950/40 px-4 py-3 text-center">
      <div className="text-[10px] uppercase tracking-widest text-emerald-200/60">{label}</div>
      <div className="mt-1 text-3xl font-bold tabular-nums text-emerald-50">{value}</div>
    </div>
  );
}

function CityDrillSheet({
  city,
  includeInternalTest,
  onClose,
}: {
  city: string | null;
  includeInternalTest: boolean;
  onClose: () => void;
}) {
  const drillFn = useServerFn(getGrowthAtlasCityDrill);
  const q = useQuery({
    enabled: !!city,
    queryKey: ["atlas-city", city, includeInternalTest],
    queryFn: () => drillFn({ data: { city: city!, includeInternalTest } }),
    staleTime: 30_000,
  });

  return (
    <Sheet open={!!city} onOpenChange={(v) => !v && onClose()}>
      <SheetContent
        side="right"
        className="w-full max-w-md overflow-y-auto bg-black text-emerald-50"
      >
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2 text-emerald-100">
            <MapPin className="h-4 w-4" /> {city}
          </SheetTitle>
          <SheetDescription className="text-emerald-200/60">
            City-level aggregate. No exact coordinates. Real players only by default.
          </SheetDescription>
        </SheetHeader>
        {q.isLoading && <div className="mt-6 text-sm text-emerald-200/50">Loading…</div>}
        {q.data && (
          <div className="mt-4 space-y-4">
            {q.data.belowOperationsThreshold ? (
              <div className="rounded-lg border border-amber-900/50 bg-amber-950/30 p-3 text-xs text-amber-100">
                This city is below the Operations Map privacy threshold (≥ {q.data.privacyThreshold}
                ). Only aggregate metrics are shown; do not publish this city name.
              </div>
            ) : q.data.belowShowcaseThreshold ? (
              <div className="rounded-lg border border-amber-900/50 bg-amber-950/20 p-3 text-xs text-amber-100">
                Below the Showcase privacy threshold (≥ {q.data.showcaseThreshold}). Safe for staff
                operations view; do not include this city name in screenshots or public posts.
              </div>
            ) : null}
            <div className="grid grid-cols-2 gap-2">
              <Stat label="Eligible real players" value={q.data.eligibleRealPlayers} />
              <Stat label="Online now (5m)" value={q.data.onlineNow} />
              <Stat label="Active 7d" value={q.data.active7d} />
              <Stat label="New 30d" value={q.data.new30d} />
              <Stat label="New today" value={q.data.newToday} />
              <Stat label="Onboarded %" value={Math.round(q.data.onboardingRate * 100)} />
            </div>
            {q.data.openSupport != null && (
              <div className="rounded-lg border border-emerald-900/40 bg-emerald-950/30 p-3 text-xs text-emerald-100">
                Open support threads: <strong>{q.data.openSupport}</strong>
              </div>
            )}
            {q.data.topSports.length > 0 && (
              <div className="rounded-lg border border-emerald-900/40 bg-emerald-950/30 p-3">
                <div className="mb-1 text-[10px] uppercase tracking-wider text-emerald-200/50">
                  Top sports
                </div>
                <ul className="text-sm">
                  {q.data.topSports.map((s) => (
                    <li key={s.name} className="flex justify-between">
                      <span>{s.name}</span>
                      <span className="tabular-nums text-emerald-200/60">{s.count}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="text-[11px] text-emerald-200/40">
              Data source: <code>profiles + user_presence + account_classifications</code>.
              Generated {new Date(q.data.generatedAt).toLocaleTimeString()}.
            </div>
            <Link
              to="/admin/users"
              search={(prev: any) => ({ ...prev, tab: "directory", city }) as any}
              className="mt-2 inline-flex w-full items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-black hover:bg-emerald-500"
              onClick={onClose}
            >
              Open Directory filtered to {city}
            </Link>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
