import { Download, Library, Lock, RotateCcw, Truck, UserCheck, Zap } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useI18n } from "@/lib/i18n";

/**
 * BuyTrustStrip — three reassurance marks directly above the Buy button
 * (owner request 2026-10-05; restores the 3-icon row removed in August).
 *
 * Honesty rule: every claim is something the checkout actually does for that
 * product kind. Physical goods ship tracked with the 14-day "wrong or damaged"
 * promise from store_settings; digital files land in /library immediately;
 * power-ups activate on the paying account. External links never render it
 * (the caller hides the strip for them).
 */
export type BuyTrustKind = string | null | undefined;

type Item = { icon: LucideIcon; key: string };

export function buyTrustItems(kind: BuyTrustKind, opts?: { hideReturns?: boolean }): Item[] {
  const secure: Item = { icon: Lock, key: "store.pdp.trustStrip.secure" };
  if (kind === "digital_download") {
    return [
      secure,
      { icon: Download, key: "store.pdp.trustStrip.instantDownload" },
      { icon: Library, key: "store.pdp.trustStrip.library" },
    ];
  }
  if (kind === "power_up") {
    return [
      secure,
      { icon: Zap, key: "store.pdp.trustStrip.activatesInstantly" },
      { icon: UserCheck, key: "store.pdp.trustStrip.accountBound" },
    ];
  }
  const items = [
    secure,
    { icon: Truck, key: "store.pdp.trustStrip.trackedDelivery" },
    { icon: RotateCcw, key: "store.pdp.trustStrip.easyReturns" },
  ];
  // Product-level opt-out (metadata.returns_promise === false) drops the
  // returns line until the owner confirms a returns policy for that product.
  return opts?.hideReturns
    ? items.filter((i) => i.key !== "store.pdp.trustStrip.easyReturns")
    : items;
}

export function BuyTrustStrip({
  kind,
  compact = false,
  hideReturns = false,
}: {
  kind: BuyTrustKind;
  compact?: boolean;
  hideReturns?: boolean;
}) {
  const { t } = useI18n();
  if (kind === "external_link") return null;
  const items = buyTrustItems(kind, { hideReturns });
  // Two marks (returns hidden) must fill the row: a fixed 3-col grid left an empty third cell.
  const cols = items.length === 2 ? "grid-cols-2" : "grid-cols-3";
  return (
    <ul
      data-testid="pdp-buy-trust-strip"
      data-kind={kind ?? "physical"}
      aria-label={t("store.pdp.trustStrip.label")}
      className={
        compact
          ? `mt-1 grid ${cols} gap-1 text-[10px] leading-tight text-mist`
          : `mb-3 grid ${cols} gap-2 text-[11px] leading-tight text-pearl/80`
      }
    >
      {items.map(({ icon: Icon, key }, i) => (
        <li
          key={key}
          className={
            compact
              ? "flex min-w-0 items-center justify-center gap-1"
              : "flex min-w-0 flex-col items-center gap-1.5 rounded-xl border border-border/60 bg-card/50 px-1.5 py-2 text-center"
          }
        >
          <Icon
            aria-hidden="true"
            className={`${compact ? "h-3 w-3" : "h-4 w-4"} shrink-0 ${i === 0 ? "text-emerald-300" : "text-amber-300"}`}
          />
          <span className="min-w-0 [overflow-wrap:anywhere]">{t(key)}</span>
        </li>
      ))}
    </ul>
  );
}
