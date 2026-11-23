import type { GwpOffer } from "@/lib/store-offers";

/**
 * Only displays gift options read from the published catalogue.
 * The server re-evaluates triggers, stock, membership, cap and price.
 * This selection is never a payment or gift grant by itself.
 */
export function GwpGiftPicker({
  offer,
  selectedId,
  onChange,
}: {
  offer: GwpOffer | null;
  selectedId: string | null;
  onChange: (id: string | null) => void;
}) {
  if (!offer?.active || offer.reward_type !== "product" || offer.selection_mode !== "customer") {
    return null;
  }
  const options = offer.gift_variant_options ?? [];
  return (
    <section
      className="rounded-xl border border-emerald-400/30 bg-emerald-500/5 p-4"
      aria-label="Optional free gift"
      data-testid="gift-variant-picker"
    >
      <label htmlFor="checkout-gift-variant" className="mb-2 block text-sm font-semibold">
        Choose your free gift, if eligible
      </label>
      <select
        id="checkout-gift-variant"
        className="min-h-11 w-full rounded-md border border-border bg-card px-3 py-2 text-sm"
        value={selectedId ?? ""}
        onChange={(event) => onChange(event.target.value || null)}
      >
        <option value="">No gift selected</option>
        {options.map((option) => (
          <option value={option.id} key={option.id}>
            {option.label}
          </option>
        ))}
      </select>
      {options.length === 0 ? (
        <p role="status" className="mt-2 text-xs text-muted-foreground">
          No gift variants are currently available.
        </p>
      ) : (
        <p className="mt-2 text-xs text-muted-foreground">
          This gift is free only after the final quote confirms purchase, membership, stock and
          campaign eligibility. Changing the selection recalculates the quote.
        </p>
      )}
    </section>
  );
}
