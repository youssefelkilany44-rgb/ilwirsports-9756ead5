import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { motion, AnimatePresence } from "framer-motion";
import { MapPin, Search, Globe2, Check, Info } from "lucide-react";
import {
  flagEmoji,
  COUNTRY_NAMES,
  type Region,
  type LocationSource,
} from "@/lib/location";
import { listCountriesFn } from "@/lib/location.functions";
import { useRegionContext } from "@/lib/region-context";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { useMotionPrefsStore, resolveReducedMotion } from "@/lib/motion-prefs";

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

/**
 * Region chip for the home header. Reads from RegionProvider so the chip,
 * the venue picker, and the home feed all share one resolved region.
 */
export function RegionPicker({ onChange }: { onChange?: (r: Region) => void }) {
  const reduced = useReducedMotion();
  const { region, setRegion } = useRegionContext();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    onChange?.(region);
  }, [region, onChange]);

  const tooltip = `${SOURCE_LABEL[region.source]} · ${region.confidence} confidence`;

  return (
    <>
      <TooltipProvider delayDuration={200}>
        <Tooltip>
          <TooltipTrigger asChild>
            <motion.button
              type="button"
              whileTap={reduced ? undefined : { scale: 0.96 }}
              onClick={() => setOpen(true)}
              className="inline-flex items-center gap-2 rounded-full border border-[var(--border-active-emerald)] bg-[var(--surface-glass)] px-3 py-1.5 text-[11px] font-semibold text-pearl shadow-depth-1 backdrop-blur-xl transition-colors hover:bg-emerald/10"
              aria-label={`Region: ${region.countryName ?? region.country} (${tooltip}). Tap to change.`}
              data-source={region.source}
              data-confidence={region.confidence}
            >
              <span aria-hidden className="text-base leading-none">{flagEmoji(region.country)}</span>
              <span className="hidden sm:inline">{region.countryName ?? region.country}</span>
              <span className="sm:hidden">{region.country}</span>
              <span
                className={
                  "ml-0.5 rounded-full border border-border/60 bg-card/40 px-1.5 py-[1px] text-[8.5px] uppercase tracking-[0.18em] " +
                  confidenceTone(region.confidence)
                }
              >
                {SOURCE_BADGE[region.source]}
              </span>
              <Info className="h-3 w-3 text-mist" aria-hidden />
            </motion.button>
          </TooltipTrigger>
          <TooltipContent side="bottom" className="max-w-[220px] text-xs">
            <p className="font-semibold text-pearl">
              {region.countryName ?? region.country}
              {region.city ? ` · ${region.city}` : ""}
            </p>
            <p className="mt-0.5 text-mist">
              Source: <span className="text-pearl">{SOURCE_LABEL[region.source]}</span>
            </p>
            <p className="text-mist">
              Confidence: <span className={confidenceTone(region.confidence)}>{region.confidence}</span>
            </p>
            <p className="mt-1 text-mist">Tap to change region.</p>
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>

      <RegionPickerSheet
        open={open}
        onOpenChange={setOpen}
        currentCountry={region.country}
        onSelect={(country, city) => {
          setRegion(country, city);
          toast.success(`Region set to ${COUNTRY_NAMES[country] ?? country}`, {
            description: city ?? undefined,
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
  onSelect,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  currentCountry: string;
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

  const list = (data?.countries ?? []).filter((c) =>
    q ? c.name.toLowerCase().includes(q.toLowerCase()) || c.country.toLowerCase().includes(q.toLowerCase()) : true,
  );

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="h-[80vh] rounded-t-3xl border-t border-[var(--border-active-emerald)] bg-background/95 backdrop-blur-2xl"
      >
        <SheetHeader className="text-left">
          <SheetTitle className="flex items-center gap-2 font-display text-lg text-pearl">
            <Globe2 className="h-5 w-5 text-emerald" />
            Choose your region
          </SheetTitle>
          <p className="text-xs text-mist">
            Personalises venues, currency, and nearby sessions. No GPS required.
          </p>
        </SheetHeader>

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

        <div className="mt-3 -mx-2 max-h-[58vh] overflow-y-auto px-2 pb-6">
          <AnimatePresence initial={false}>
            {list.map((c, i) => {
              const active = c.country === currentCountry;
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
                    {c.default_city && (
                      <p className="flex items-center gap-1 truncate text-[11px] text-mist">
                        <MapPin className="h-3 w-3" /> {c.default_city}
                      </p>
                    )}
                  </div>
                  <span className="text-[10px] font-mono uppercase tracking-[0.2em] text-mist">
                    {c.currency}
                  </span>
                  {active && <Check className="h-4 w-4 text-emerald" />}
                </motion.button>
              );
            })}
            {list.length === 0 && (
              <p className="mt-6 text-center text-xs text-mist">No matches.</p>
            )}
          </AnimatePresence>
        </div>

        <div className="absolute inset-x-0 bottom-0 border-t border-border bg-background/95 px-4 py-3 backdrop-blur-xl">
          <Button
            variant="secondary"
            className="w-full"
            onClick={() => onOpenChange(false)}
          >
            Close
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
