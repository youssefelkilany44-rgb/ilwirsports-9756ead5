import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { motion, AnimatePresence } from "framer-motion";
import { MapPin, Search, Globe2, Check, ChevronDown, Info, Bookmark, Flame } from "lucide-react";
import { CountryFlag } from "@/components/location/CountryFlag";
import {
  flagEmoji,
  COUNTRY_NAMES,
  COUNTRY_CURRENCY,
  type Region,
  type LocationSource,
} from "@/lib/location";
import { listCountriesFn } from "@/lib/location.functions";
import { useRegionContext } from "@/lib/region-context";
import { useDiscoveryMode } from "@/lib/discovery-origin";
import { useGeoStore } from "@/lib/geo";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { useMotionPrefsStore, resolveReducedMotion } from "@/lib/motion-prefs";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";

function useReducedMotion() {
  const mode = useMotionPrefsStore((s) => s.mode);
  const osReduced =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  return resolveReducedMotion(mode, !!osReduced);
}

const SOURCE_LABEL: Record<LocationSource, string> = {
  user: "Manually selected",
  saved: "Last selection",
  gps: "GPS",
  ip: "Network (IP)",
  locale: "Device language",
  timezone: "Device timezone",
  default: "Default fallback",
};

const SOURCE_BADGE: Record<LocationSource, string> = {
  user: "Saved",
  saved: "Saved",
  gps: "GPS",
  ip: "IP",
  locale: "Locale",
  timezone: "TZ",
  default: "Default",
};

function confidenceTone(c: Region["confidence"]) {
  if (c === "high") return "text-emerald";
  if (c === "medium") return "text-pearl";
  return "text-amber-300";
}

/* ────────────────── Saved regions (localStorage) ──────────────────
 * Lightweight client-side recents list of country codes the user has
 * picked. Independent from the auth-backed primary region (which lives
 * in RegionContext / DB). This is purely for quick-switching ecosystems.
 * NOTE: This is region-only. It never affects live GPS / nearby maps.
 */
const SAVED_KEY = "ilwir.region.saved.v1";
const SAVED_MAX = 5;

function readSaved(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(SAVED_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((x) => typeof x === "string").slice(0, SAVED_MAX) : [];
  } catch {
    return [];
  }
}
function writeSaved(cc: string) {
  if (typeof window === "undefined") return;
  try {
    const prev = readSaved().filter((c) => c !== cc);
    const next = [cc, ...prev].slice(0, SAVED_MAX);
    localStorage.setItem(SAVED_KEY, JSON.stringify(next));
  } catch {
    /* quota */
  }
}

/**
 * Region chip for the home header. Reads from RegionProvider so the chip,
 * the venue picker, and the home feed all share one resolved region.
 *
 * The same region selection also powers Home, Sessions and the discovery
 * map when the player chooses a manual region. "Use my current location"
 * restores the automatic GPS-first discovery path.
 */
export function RegionPicker({ onChange }: { onChange?: (r: Region) => void }) {
  const reduced = useReducedMotion();
  const { region, setRegion, manualOverride } = useRegionContext();
  const setDiscoveryMode = useDiscoveryMode((s) => s.setMode);
  const discoveryMode = useDiscoveryMode((s) => s.mode);
  const requestGps = useGeoStore((s) => s.request);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    onChange?.(region);
  }, [region, onChange]);

  const badgeLabel = manualOverride ? "Saved" : SOURCE_BADGE[region.source];
  const badgeTone = manualOverride ? "text-emerald" : confidenceTone(region.confidence);
  const tooltip = `${manualOverride ? "Manual choice" : SOURCE_LABEL[region.source]} · ${region.confidence} confidence`;

  /*
    D11-F5 (Phase D) — WCAG 2.5.3, label in name.

    axe's `label-content-name-mismatch` requires the *whole* visible text of a
    labelled widget to be contained in its accessible name. The chip visibly
    shows the flag (aria-hidden, but still visible text), the country code, and
    a "Saved" badge when the region was a manual choice — so the name starts
    with exactly that string, in the same order, and only then explains
    itself. "Ecosystem region: …" used to come first, which meant the name
    contained none of what the chip shows.
  */
  const visibleChip = manualOverride ? `${region.country} Saved` : region.country;

  return (
    <>
      <TooltipProvider delayDuration={300}>
        <Tooltip open={open ? false : undefined}>
          <TooltipTrigger asChild>
            <motion.button
              type="button"
              whileTap={reduced ? undefined : { scale: 0.96 }}
              onClick={() => setOpen(true)}
              className="group inline-flex min-h-9 items-center gap-2 rounded-full border border-[var(--border-active-emerald)] bg-[var(--surface-glass)] px-3 py-1.5 text-[11px] font-semibold text-pearl shadow-depth-1 backdrop-blur-xl transition-all hover:bg-emerald/10 hover:shadow-[0_0_22px_-6px_color-mix(in_oklab,var(--emerald-glow)_60%,transparent)]"
              aria-label={`${visibleChip} — Region: ${region.countryName ?? region.country} (${tooltip}). Discovery: ${discoveryMode === "device" ? "device GPS" : manualOverride ? "selected region" : "automatic location"}. Tap to change.`}
              data-source={region.source}
              data-confidence={region.confidence}
            >
              <CountryFlag code={region.country} />
              <span className="text-[11px] font-bold tracking-wide">{region.country}</span>
              {manualOverride && (
                <span className="ml-0.5 inline-flex items-center gap-1 rounded-full border border-emerald-ink/35 bg-emerald/15 px-1.5 py-[1px] text-[8px] font-bold uppercase tracking-[0.2em] text-emerald-ink">
                  Saved
                </span>
              )}
              <ChevronDown className="h-3.5 w-3.5 text-mist transition-transform group-hover:translate-y-[1px]" aria-hidden />
            </motion.button>
          </TooltipTrigger>
          <TooltipContent side="bottom" align="end" sideOffset={8} collisionPadding={16} className="max-w-[260px] text-xs">
            <div className="flex items-center justify-between gap-2">
              <p className="font-semibold text-popover-foreground">
                {region.countryName ?? region.country}
                {region.city ? ` · ${region.city}` : ""}
              </p>
              <span className="rounded-full border border-emerald-ink/30 bg-emerald/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-ink">
                {discoveryMode === "device" ? "Using GPS" : "Saved region"}
              </span>
            </div>
            <p className="mt-1 text-[11px] leading-snug text-muted-foreground">
              Shows nearby games &amp; venues · Click to change or restore GPS
            </p>
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>

      <RegionPickerSheet
        open={open}
        onOpenChange={setOpen}
        currentCountry={region.country}
        onUseGps={() => {
          setDiscoveryMode("device");
          requestGps();
          toast.info("Checking device location", { description: "If permission is unavailable, regional discovery stays available." });
          setOpen(false);
        }}
        onSelect={(country, city) => {
          setDiscoveryMode("region");
          setRegion(country, city);
          writeSaved(country);
          toast.success(`Discovering ${COUNTRY_NAMES[country] ?? country}`, {
            description: `${city ?? COUNTRY_NAMES[country] ?? country} is now the nearby search region. Use GPS to switch back.`,
          });
          setOpen(false);
        }}
      />
    </>
  );
}

function RegionPickerSheet({
  open,
  onOpenChange,
  currentCountry,
  onUseGps,
  onSelect,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  currentCountry: string;
  onUseGps: () => void;
  onSelect: (country: string, city?: string | null) => void;
}) {
  const listCountries = useServerFn(listCountriesFn);
  const { data } = useQuery({
    queryKey: ["location", "countries"],
    enabled: open,
    queryFn: () => listCountries({ data: undefined as any }),
    staleTime: 24 * 60 * 60_000,
  });
  const [q, setQ] = useState("");
  const reduced = useReducedMotion();

  // Saved/recent regions — re-read each time the sheet opens.
  const [saved, setSaved] = useState<string[]>(() => readSaved());
  useEffect(() => {
    if (open) setSaved(readSaved());
  }, [open]);

  type CountryRow = {
    country: string;
    name: string;
    currency: string;
    default_city: string | null;
    top_sports: string[] | null;
  };
  const all = (data?.countries ?? []) as CountryRow[];
  const byCode = useMemo(() => {
    const m = new Map<string, CountryRow>();
    for (const c of all) m.set(c.country, c);
    return m;
  }, [all]);

  const list = all.filter((c) =>
    q
      ? c.name.toLowerCase().includes(q.toLowerCase()) ||
        c.country.toLowerCase().includes(q.toLowerCase())
      : true,
  );

  const savedRows = saved
    .map(
      (cc) =>
        byCode.get(cc) ??
        ({
          country: cc,
          name: COUNTRY_NAMES[cc] ?? cc,
          currency: COUNTRY_CURRENCY[cc] ?? "USD",
          default_city: null,
          top_sports: null,
        } as CountryRow),
    )
    .filter(Boolean);

  // Curated popular ecosystems — always rendered immediately on first open
  // so the sheet feels populated even before the user has any saved regions.
  const POPULAR_CC = ["MY", "ID", "SG", "AE", "GB", "US", "IN", "AU"];
  const popularRows = POPULAR_CC.map((cc) => byCode.get(cc)).filter((c): c is CountryRow =>
    Boolean(c),
  );

  const clearSaved = useCallback(() => {
    try {
      localStorage.removeItem(SAVED_KEY);
    } catch {
      /* ignore */
    }
    setSaved([]);
  }, []);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="h-[85vh] rounded-t-3xl border-t border-[var(--border-active-emerald)] bg-background/95 backdrop-blur-2xl"
      >
        <SheetHeader className="text-left">
          <SheetTitle className="flex items-center gap-2 font-display text-lg text-pearl">
            <Globe2 className="h-5 w-5 text-emerald" />
            Choose where to play
          </SheetTitle>
          <p className="text-xs text-mist">
            Use your location for nearby games, or choose a region to explore manually.
          </p>
          <div className="mt-1 inline-flex items-start gap-1.5 rounded-lg border border-emerald/20 bg-emerald/[0.06] px-2.5 py-1.5 text-[10.5px] leading-snug text-pearl/85">
            <Info className="mt-[1px] h-3 w-3 shrink-0 text-emerald" />
            <span>
              <strong className="font-semibold text-emerald">You control discovery.</strong> Use GPS for real nearby distances.
              Choose another country to explore there; when you're in the selected country, your device location takes priority.
            </span>
          </div>
        </SheetHeader>

        <button
          type="button"
          onClick={onUseGps}
          className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-emerald-core/40 bg-emerald-core/15 px-4 text-sm font-semibold text-emerald-glow transition-colors hover:bg-emerald-core/25"
        >
          <MapPin className="h-4 w-4" /> Use my current location
        </button>
        <div className="mt-3 flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2">
          <Search className="h-4 w-4 text-mist" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search country…"
            className="h-8 border-0 bg-transparent p-0 text-sm focus-visible:ring-0"
            autoFocus
          />
        </div>

        {/* Saved / recent regions — quick swap */}
        {!q && savedRows.length > 0 && (
          <div className="mt-3">
            <div className="mb-1.5 flex items-center justify-between px-1">
              <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-mist">
                <Bookmark className="h-3 w-3 text-gold" /> Saved regions
              </p>
              <button
                type="button"
                onClick={clearSaved}
                className="text-[10px] uppercase tracking-[0.18em] text-mist hover:text-pearl"
              >
                Clear
              </button>
            </div>
            <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
              {savedRows.map((c) => {
                const active = c.country === currentCountry;
                return (
                  <button
                    key={c.country}
                    type="button"
                    onClick={() => onSelect(c.country, c.default_city)}
                    className={
                      "flex shrink-0 items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition-colors " +
                      (active
                        ? "border-[var(--border-active-emerald)] bg-emerald/15 text-pearl glow-emerald-sm"
                        : "border-border bg-card text-pearl hover:bg-card/70")
                    }
                  >
                    <span aria-hidden className="text-sm leading-none">
                      {flagEmoji(c.country)}
                    </span>
                    <span className="truncate max-w-[110px]">{c.name}</span>
                    <span className="text-[9px] font-mono uppercase tracking-[0.18em] text-mist">
                      {c.currency}
                    </span>
                    {active && <Check className="h-3 w-3 text-emerald" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Popular ecosystems — always-on, populated on first open */}
        {!q && popularRows.length > 0 && (
          <div className="mt-3">
            <p className="mb-1.5 flex items-center gap-1.5 px-1 text-[10px] font-semibold uppercase tracking-[0.22em] text-mist">
              <Flame className="h-3 w-3 text-emerald" /> Popular ecosystems
            </p>
            <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
              {popularRows.map((c) => {
                const active = c.country === currentCountry;
                return (
                  <button
                    key={`pop-${c.country}`}
                    type="button"
                    onClick={() => onSelect(c.country, c.default_city)}
                    className={
                      "flex shrink-0 items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition-colors " +
                      (active
                        ? "border-[var(--border-active-emerald)] bg-emerald/15 text-pearl glow-emerald-sm"
                        : "border-border bg-card text-pearl hover:bg-card/70")
                    }
                  >
                    <span aria-hidden className="text-sm leading-none">
                      {flagEmoji(c.country)}
                    </span>
                    <span className="truncate max-w-[110px]">{c.name}</span>
                    <span className="text-[9px] font-mono uppercase tracking-[0.18em] text-mist">
                      {c.currency}
                    </span>
                    {active && <Check className="h-3 w-3 text-emerald" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="mt-3 -mx-2 max-h-[52vh] overflow-y-auto px-2 pb-24">
          <AnimatePresence initial={false}>
            {list.map((c, i) => {
              const active = c.country === currentCountry;
              const sports = (c.top_sports ?? []).slice(0, 3);
              return (
                <motion.button
                  key={c.country}
                  type="button"
                  initial={reduced ? false : { opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: reduced ? 0 : Math.min(i * 0.01, 0.15) }}
                  onClick={() => onSelect(c.country, c.default_city)}
                  className={
                    "mt-1 flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors " +
                    (active
                      ? "border-[var(--border-active-emerald)] bg-emerald/10 glow-emerald-sm"
                      : "border-border bg-card hover:bg-card/70")
                  }
                >
                  <span className="text-xl leading-none" aria-hidden>
                    {flagEmoji(c.country)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-pearl">{c.name}</p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10.5px] text-mist">
                      {c.default_city && (
                        <span className="inline-flex items-center gap-1 truncate">
                          <MapPin className="h-3 w-3" /> {c.default_city}
                        </span>
                      )}
                      {sports.length > 0 && (
                        <span className="inline-flex items-center gap-1 text-pearl/70">
                          <DiamondIcon className="h-3 w-3 text-gold/80" />
                          <span className="truncate">{sports.join(" • ")}</span>
                        </span>
                      )}
                    </div>
                  </div>
                  <span className="rounded-md border border-border/60 bg-card/50 px-1.5 py-[2px] text-[10px] font-mono uppercase tracking-[0.2em] text-mist">
                    {c.currency}
                  </span>
                  {active && <Check className="h-4 w-4 text-emerald" />}
                </motion.button>
              );
            })}
            {list.length === 0 && <p className="mt-6 text-center text-xs text-mist">No matches.</p>}
          </AnimatePresence>
        </div>

        <div className="absolute inset-x-0 bottom-0 border-t border-border bg-background/95 px-4 py-3 backdrop-blur-xl">
          <Button variant="secondary" className="w-full" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
