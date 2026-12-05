import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Globe, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";

export interface HitPayCurrencyOption {
  code: string;
  name: string;
  popular?: boolean;
}

/**
 * 134-currency checkout selector (the stale "135" count was corrected 2026-12-05;
 * this list is identical to HITPAY_CURRENCY_LIST in src/lib/store-currencies.ts).
 * Only the 28 codes named in HitPay's current docs
 * (docs.hitpayapp.com/apis/guide/payment-methods-reference) are confirmed; the
 * remaining 106 are unverified and can be rejected by HitPay at payment start.
 * Malaysian Ringgit (MYR) is pinned first as the default currency.
 */
export const HITPAY_SUPPORTED_CURRENCIES: readonly HitPayCurrencyOption[] = [
  { code: "MYR", name: "Malaysian Ringgit", popular: true },
  { code: "USD", name: "US Dollar", popular: true },
  { code: "SGD", name: "Singapore Dollar", popular: true },
  { code: "EUR", name: "Euro", popular: true },
  { code: "GBP", name: "British Pound", popular: true },
  { code: "AUD", name: "Australian Dollar", popular: true },
  { code: "SAR", name: "Saudi Riyal", popular: true },
  { code: "AED", name: "UAE Dirham", popular: true },
  { code: "QAR", name: "Qatari Riyal", popular: true },
  { code: "IDR", name: "Indonesian Rupiah", popular: true },
  { code: "BND", name: "Brunei Dollar", popular: true },
  { code: "THB", name: "Thai Baht", popular: true },
  { code: "TRY", name: "Turkish Lira", popular: true },
  { code: "CNY", name: "Chinese Yuan", popular: true },
  { code: "PKR", name: "Pakistani Rupee", popular: true },
  { code: "INR", name: "Indian Rupee", popular: true },
  { code: "PHP", name: "Philippine Peso", popular: true },
  { code: "VND", name: "Vietnamese Dong", popular: true },
  { code: "KRW", name: "South Korean Won", popular: true },
  { code: "JPY", name: "Japanese Yen", popular: true },
  { code: "ALL", name: "Albanian Lek" },
  { code: "AMD", name: "Armenian Dram" },
  { code: "ANG", name: "Netherlands Antillean Guilder" },
  { code: "AOA", name: "Angolan Kwanza" },
  { code: "ARS", name: "Argentine Peso" },
  { code: "AWG", name: "Aruban Florin" },
  { code: "AZN", name: "Azerbaijani Manat" },
  { code: "BAM", name: "Bosnia-Herzegovina Mark" },
  { code: "BBD", name: "Barbadian Dollar" },
  { code: "BDT", name: "Bangladeshi Taka" },
  { code: "BGN", name: "Bulgarian Lev" },
  { code: "BIF", name: "Burundian Franc" },
  { code: "BMD", name: "Bermudan Dollar" },
  { code: "BOB", name: "Bolivian Boliviano" },
  { code: "BRL", name: "Brazilian Real" },
  { code: "BSD", name: "Bahamian Dollar" },
  { code: "BWP", name: "Botswanan Pula" },
  { code: "BZD", name: "Belize Dollar" },
  { code: "CAD", name: "Canadian Dollar" },
  { code: "CDF", name: "Congolese Franc" },
  { code: "CHF", name: "Swiss Franc" },
  { code: "CLP", name: "Chilean Peso" },
  { code: "COP", name: "Colombian Peso" },
  { code: "CRC", name: "Costa Rican Colón" },
  { code: "CVE", name: "Cape Verdean Escudo" },
  { code: "CZK", name: "Czech Koruna" },
  { code: "DJF", name: "Djiboutian Franc" },
  { code: "DKK", name: "Danish Krone" },
  { code: "DOP", name: "Dominican Peso" },
  { code: "DZD", name: "Algerian Dinar" },
  { code: "EGP", name: "Egyptian Pound" },
  { code: "ETB", name: "Ethiopian Birr" },
  { code: "FJD", name: "Fijian Dollar" },
  { code: "FKP", name: "Falkland Islands Pound" },
  { code: "GEL", name: "Georgian Lari" },
  { code: "GIP", name: "Gibraltar Pound" },
  { code: "GMD", name: "Gambian Dalasi" },
  { code: "GNF", name: "Guinean Franc" },
  { code: "GTQ", name: "Guatemalan Quetzal" },
  { code: "GYD", name: "Guyanaese Dollar" },
  { code: "HKD", name: "Hong Kong Dollar" },
  { code: "HNL", name: "Honduran Lempira" },
  { code: "HRK", name: "Croatian Kuna" },
  { code: "HTG", name: "Haitian Gourde" },
  { code: "HUF", name: "Hungarian Forint" },
  { code: "ILS", name: "Israeli New Shekel" },
  { code: "ISK", name: "Icelandic Króna" },
  { code: "JMD", name: "Jamaican Dollar" },
  { code: "KES", name: "Kenyan Shilling" },
  { code: "KGS", name: "Kyrgystani Som" },
  { code: "KHR", name: "Cambodian Riel" },
  { code: "KMF", name: "Comorian Franc" },
  { code: "KYD", name: "Cayman Islands Dollar" },
  { code: "KZT", name: "Kazakhstani Tenge" },
  { code: "LAK", name: "Laotian Kip" },
  { code: "LBP", name: "Lebanese Pound" },
  { code: "LKR", name: "Sri Lankan Rupee" },
  { code: "LRD", name: "Liberian Dollar" },
  { code: "LSL", name: "Lesotho Loti" },
  { code: "MAD", name: "Moroccan Dirham" },
  { code: "MDL", name: "Moldovan Leu" },
  { code: "MGA", name: "Malagasy Ariary" },
  { code: "MKD", name: "Macedonian Denar" },
  { code: "MMK", name: "Myanmar Kyat" },
  { code: "MNT", name: "Mongolian Tugrik" },
  { code: "MOP", name: "Macanese Pataca" },
  { code: "MRO", name: "Mauritanian Ouguiya" },
  { code: "MUR", name: "Mauritian Rupee" },
  { code: "MVR", name: "Maldivian Rufiyaa" },
  { code: "MWK", name: "Malawian Kwacha" },
  { code: "MXN", name: "Mexican Peso" },
  { code: "MZN", name: "Mozambican Metical" },
  { code: "NAD", name: "Namibian Dollar" },
  { code: "NGN", name: "Nigerian Naira" },
  { code: "NIO", name: "Nicaraguan Córdoba" },
  { code: "NOK", name: "Norwegian Krone" },
  { code: "NPR", name: "Nepalese Rupee" },
  { code: "NZD", name: "New Zealand Dollar" },
  { code: "PAB", name: "Panamanian Balboa" },
  { code: "PEN", name: "Peruvian Sol" },
  { code: "PGK", name: "Papua New Guinean Kina" },
  { code: "PLN", name: "Polish Zloty" },
  { code: "PYG", name: "Paraguayan Guarani" },
  { code: "RON", name: "Romanian Leu" },
  { code: "RSD", name: "Serbian Dinar" },
  { code: "RUB", name: "Russian Ruble" },
  { code: "RWF", name: "Rwandan Franc" },
  { code: "SBD", name: "Solomon Islands Dollar" },
  { code: "SCR", name: "Seychellois Rupee" },
  { code: "SEK", name: "Swedish Krona" },
  { code: "SHP", name: "Saint Helena Pound" },
  { code: "SLL", name: "Sierra Leonean Leone" },
  { code: "SOS", name: "Somali Shilling" },
  { code: "SRD", name: "Surinamese Dollar" },
  { code: "STD", name: "São Tomé & Príncipe Dobra" },
  { code: "SZL", name: "Swazi Lilangeni" },
  { code: "TJS", name: "Tajikistani Somoni" },
  { code: "TOP", name: "Tongan Paʻanga" },
  { code: "TTD", name: "Trinidad & Tobago Dollar" },
  { code: "TWD", name: "New Taiwan Dollar" },
  { code: "TZS", name: "Tanzanian Shilling" },
  { code: "UAH", name: "Ukrainian Hryvnia" },
  { code: "UGX", name: "Ugandan Shilling" },
  { code: "UYU", name: "Uruguayan Peso" },
  { code: "UZS", name: "Uzbekistani Som" },
  { code: "VUV", name: "Vanuatu Vatu" },
  { code: "WST", name: "Samoan Tala" },
  { code: "XAF", name: "Central African CFA Franc" },
  { code: "XCD", name: "East Caribbean Dollar" },
  { code: "XOF", name: "West African CFA Franc" },
  { code: "XPF", name: "CFP Franc" },
  { code: "YER", name: "Yemeni Rial" },
  { code: "ZAR", name: "South African Rand" },
  { code: "ZMW", name: "Zambian Kwacha" },
] as const;

/** Indicative display FX rates relative to 1 MYR for major currencies (HitPay / bank handles exact settlement). */
const MYR_FX_TABLE: Record<string, number> = {
  MYR: 1,
  USD: 0.225,
  SGD: 0.3,
  BND: 0.3,
  EUR: 0.21,
  GBP: 0.178,
  AUD: 0.345,
  CAD: 0.315,
  NZD: 0.38,
  CHF: 0.198,
  SAR: 0.845,
  AED: 0.826,
  QAR: 0.82,
  IDR: 3560,
  THB: 7.75,
  TRY: 7.8,
  CNY: 1.63,
  HKD: 1.75,
  TWD: 7.3,
  JPY: 34.2,
  KRW: 315,
  INR: 19.0,
  PKR: 62.6,
  PHP: 13.1,
  VND: 5720,
  EGP: 11.1,
  ZAR: 4.05,
};

export function formatIndicativeCurrencyCodeFromMyr(
  myrCents: number,
  targetCurrency: string | null | undefined,
): { currency: string; formatted: string } | null {
  const code = (targetCurrency ?? "MYR").trim().toUpperCase();
  if (!code || code === "MYR") return null;
  const rate = MYR_FX_TABLE[code];
  if (!rate) {
    return { currency: code, formatted: code };
  }
  const value = (myrCents / 100) * rate;
  const decimals = rate >= 50 ? 0 : 2;
  return {
    currency: code,
    formatted: `${code} ${value.toFixed(decimals)}`,
  };
}

export interface DigitalCurrencySelectProps {
  id: string;
  value: string;
  onChange: (currencyCode: string) => void;
  disabled?: boolean;
}

/**
 * Worldwide HitPay currency selector for paid digital products (no shipping).
 * Defaults to MYR; lets international buyers pick any of HitPay's 135 card-supported currencies.
 */
export function DigitalCurrencySelect({
  id,
  value,
  onChange,
  disabled = false,
}: DigitalCurrencySelectProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listboxId = useId();

  const normalized = (value || "MYR").trim().toUpperCase();
  const selected =
    HITPAY_SUPPORTED_CURRENCIES.find((c) => c.code === normalized) ??
    HITPAY_SUPPORTED_CURRENCIES[0];

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return HITPAY_SUPPORTED_CURRENCIES;
    return HITPAY_SUPPORTED_CURRENCIES.filter(
      (c) => c.code.toLowerCase().includes(q) || c.name.toLowerCase().includes(q),
    );
  }, [query]);

  useEffect(() => {
    if (!open) {
      setQuery("");
      return;
    }
    searchRef.current?.focus();
    const onOutside = (ev: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(ev.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative" data-testid="digital-currency-select">
      <label htmlFor={id} className="mb-1.5 block text-xs font-medium text-foreground/80">
        {t("checkout.digitalCurrency")}
      </label>
      <button
        id={id}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-haspopup="listbox"
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left text-sm transition-all",
          "bg-card/90 text-foreground shadow-sm",
          "hover:border-gold/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold/50",
          open ? "border-gold/70 ring-1 ring-gold/30" : "border-border",
          disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer",
        )}
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className="grid h-6 w-10 shrink-0 place-items-center rounded-md border border-gold/30 bg-gold/10 font-mono text-[10px] font-bold tracking-wider text-gold notranslate"
            translate="no"
          >
            {selected.code}
          </span>
          <span className="min-w-0 truncate font-medium text-foreground">{selected.name}</span>
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          <Globe aria-hidden="true" className="h-3.5 w-3.5 text-emerald-500" />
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
        <div className="absolute z-50 mt-1.5 w-full overflow-hidden rounded-2xl border border-gold/30 bg-popover shadow-2xl ring-1 ring-black/15">
          <div className="flex items-center gap-2 border-b border-border px-3 py-2">
            <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <input
              ref={searchRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("checkout.searchCurrency")}
              className="w-full bg-transparent text-xs text-foreground outline-none placeholder:text-muted-foreground"
            />
          </div>
          <ul
            id={listboxId}
            role="listbox"
            aria-label={t("checkout.digitalCurrency")}
            className="max-h-64 overflow-y-auto p-1.5"
          >
            {filtered.map((opt) => {
              const isSelected = opt.code === selected.code;
              return (
                <li
                  key={opt.code}
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => {
                    onChange(opt.code);
                    setOpen(false);
                  }}
                  className={cn(
                    "flex cursor-pointer items-center justify-between gap-2 rounded-xl px-3 py-2 transition-colors",
                    isSelected
                      ? "bg-emerald-500/12 text-foreground ring-1 ring-emerald-500/30"
                      : "text-foreground/90 hover:bg-muted/70",
                  )}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={cn(
                        "grid h-6 w-10 shrink-0 place-items-center rounded-md border font-mono text-[10px] font-bold tracking-wider notranslate",
                        isSelected
                          ? "border-gold/60 bg-gold/15 text-gold"
                          : "border-border bg-muted/50 text-muted-foreground",
                      )}
                      translate="no"
                    >
                      {opt.code}
                    </span>
                    <span className="truncate text-xs font-medium">{opt.name}</span>
                  </span>
                  {isSelected && <Check className="h-4 w-4 shrink-0 text-emerald-500" />}
                </li>
              );
            })}
            {filtered.length === 0 && (
              <li className="px-3 py-4 text-center text-xs text-muted-foreground">
                {t("checkout.noCurrencyMatch")}
              </li>
            )}
          </ul>
        </div>
      )}
      <p className="mt-1.5 text-[11px] font-medium text-amber-600 dark:text-gold/90" data-testid="digital-currency-helper">
        {t("checkout.digitalCurrencyHelper")}
      </p>
    </div>
  );
}
