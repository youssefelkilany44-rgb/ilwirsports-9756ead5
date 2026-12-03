import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown, Globe } from "lucide-react";
import {
  SUPPORTED_SHIPPING_COUNTRIES,
  resolveShippingRegion,
  type ShippingRegion,
} from "@/lib/store-shipping";
import { cn } from "@/lib/utils";

export const REGION_DISPLAY_CURRENCY: Record<ShippingRegion, "MYR" | "SGD" | "BND" | "THB" | "IDR" | "USD"> = {
  MY: "MYR",
  SG: "SGD",
  BN: "BND",
  TH: "THB",
  ID: "IDR",
  INTL: "USD",
};

/** Fallback FX rates relative to 1 MYR (server FX resolver is authoritative). */
export const MYR_INDICATIVE_FX: Record<"MYR" | "SGD" | "BND" | "THB" | "IDR" | "USD", number> = {
  MYR: 1,
  SGD: 0.3,
  BND: 0.3,
  THB: 7.75,
  IDR: 3560,
  USD: 0.225,
};

const REGION_META: Record<ShippingRegion, { flag: string; subtitle: string }> = {
  MY: { flag: "MY", subtitle: "MYR · HitPay, FPX, Cards & DuitNow QR" },
  SG: { flag: "SG", subtitle: "SGD · Cards & PayNow" },
  BN: { flag: "BN", subtitle: "BND · International Cards" },
  TH: { flag: "TH", subtitle: "THB · International Cards" },
  ID: { flag: "ID", subtitle: "IDR · International Cards" },
  INTL: { flag: "GL", subtitle: "USD · International Cards · Worldwide Tracked Courier" },
};

export function formatIndicativeCurrencyFromMyr(
  myrCents: number,
  countryText: string | null | undefined,
): { currency: "MYR" | "SGD" | "BND" | "THB" | "IDR" | "USD"; formatted: string } | null {
  const region = resolveShippingRegion(countryText);
  const currency = REGION_DISPLAY_CURRENCY[region];
  if (currency === "MYR") return null;
  const converted = (myrCents / 100) * MYR_INDICATIVE_FX[currency];
  const decimals = currency === "IDR" ? 0 : 2;
  return {
    currency,
    formatted: `${currency} ${decimals === 0 ? Math.round(converted).toLocaleString("en-US") : converted.toFixed(2)}`,
  };
}

export interface DeliveryCountrySelectProps {
  id: string;
  label: string;
  value: string;
  onChange: (countryLabel: string) => void;
  availableRegions?: string[];
  disabled?: boolean;
  error?: string;
}

/**
 * Luxury obsidian/emerald/gold accessible delivery country selector.
 * Replaces raw browser `<select>` / free-text country inputs on `/checkout`
 * and `/checkout/guest` so shoppers get consistent multi-currency shipping
 * region mapping and keyboard/screen-reader accessibility.
 */
export function DeliveryCountrySelect({
  id,
  label,
  value,
  onChange,
  availableRegions,
  disabled = false,
  error,
}: DeliveryCountrySelectProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();

  const options = SUPPORTED_SHIPPING_COUNTRIES.filter(
    (c) => !availableRegions || availableRegions.length === 0 || availableRegions.includes(c.region),
  );
  const currentRegion = resolveShippingRegion(value);
  const selected =
    options.find((o) => o.region === currentRegion) ??
    options.find((o) => o.label.toLowerCase() === value.trim().toLowerCase()) ??
    options[0] ??
    SUPPORTED_SHIPPING_COUNTRIES[0];

  const selectedMeta = REGION_META[selected.region];
  const selectedCurrency = REGION_DISPLAY_CURRENCY[selected.region];

  useEffect(() => {
    if (!open) return;
    const handleOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <label
        htmlFor={id}
        className="mb-1.5 block text-xs font-medium text-foreground/80"
      >
        {label}
      </label>
      <button
        id={id}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-haspopup="listbox"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
        className={cn(
          "flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left text-sm transition-all",
          "bg-card/90 text-foreground shadow-sm",
          "hover:border-gold/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50",
          open ? "border-gold/70 ring-1 ring-gold/30" : "border-border",
          error ? "border-red-500/70 focus-visible:ring-red-500/40" : "",
          disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer",
        )}
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className="grid h-6 w-8 shrink-0 place-items-center rounded-md border border-gold/30 bg-gold/10 font-mono text-[10px] font-bold tracking-wider text-gold notranslate"
            translate="no"
          >
            {selectedMeta.flag}
          </span>
          <span className="min-w-0 truncate font-medium text-foreground">{selected.label}</span>
        </span>
        <span className="flex shrink-0 items-center gap-2">
          <span
            className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-emerald-600 dark:text-emerald-300 notranslate"
            translate="no"
          >
            {selectedCurrency}
          </span>
          <ChevronDown
            aria-hidden="true"
            className={cn(
              "h-4 w-4 text-muted-foreground transition-transform duration-200",
              open && "rotate-180 text-gold",
            )}
          />
        </span>
      </button>

      {open && !disabled && (
        <ul
          id={listboxId}
          role="listbox"
          aria-label={label}
          className="absolute z-50 mt-1.5 max-h-72 w-full overflow-y-auto rounded-2xl border border-gold/30 bg-popover p-1.5 shadow-2xl ring-1 ring-black/15"
        >
          {options.map((opt) => {
            const isSelected = opt.region === selected.region;
            const meta = REGION_META[opt.region];
            const cur = REGION_DISPLAY_CURRENCY[opt.region];
            return (
              <li
                key={opt.region}
                role="option"
                aria-selected={isSelected}
                onClick={() => {
                  onChange(opt.label);
                  setOpen(false);
                }}
                className={cn(
                  "flex cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2.5 transition-colors",
                  isSelected
                    ? "bg-emerald-500/12 text-foreground ring-1 ring-emerald-500/30"
                    : "text-foreground/90 hover:bg-muted/70",
                )}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    className={cn(
                      "grid h-7 w-9 shrink-0 place-items-center rounded-lg border font-mono text-[10px] font-bold tracking-wider notranslate",
                      isSelected
                        ? "border-gold/60 bg-gold/15 text-gold"
                        : "border-border bg-muted/50 text-muted-foreground",
                    )}
                    translate="no"
                  >
                    {opt.region === "INTL" ? <Globe className="h-3.5 w-3.5" /> : meta.flag}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{opt.label}</p>
                    <p className="truncate text-[11px] text-muted-foreground">{meta.subtitle}</p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span
                    className="rounded-full border border-border bg-muted/60 px-2 py-0.5 font-mono text-[10px] font-semibold text-foreground/80 notranslate"
                    translate="no"
                  >
                    {cur}
                  </span>
                  {isSelected && <Check className="h-4 w-4 text-emerald-500" />}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {error && (
        <p id={`${id}-error`} role="alert" className="mt-1 text-[11px] text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}
