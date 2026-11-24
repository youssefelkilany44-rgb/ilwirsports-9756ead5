import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { GiftCampaignFields } from "@/lib/store-gift-policy";

export type CampaignPatch = Partial<GiftCampaignFields>;
type ProductOption = { id: string; title: string; slug: string };

function localDatetime(value?: string | null): string {
  if (!value) return "";
  const instant = new Date(value);
  if (!Number.isFinite(instant.getTime())) return "";
  return new Date(instant.getTime() - instant.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}

function fromLocalDatetime(value: string): string | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : null;
}
function csvIds(value: string): string[] {
  return [
    ...new Set(
      value
        .split(",")
        .map((v) => v.trim())
        .filter(Boolean),
    ),
  ];
}
function capValue(raw: string): number | null {
  return raw.trim() ? Number(raw) : null;
}

export function GwpCampaignFields({
  value,
  products,
  onChange,
}: {
  value: CampaignPatch;
  products: ProductOption[];
  onChange: (patch: CampaignPatch) => void;
}) {
  const selectedProducts = new Set(value.trigger_product_ids ?? []);
  return (
    <fieldset className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-border p-4 md:grid-cols-2">
      <legend className="px-2 text-sm font-semibold">Gift eligibility and limits</legend>
      <div className="md:col-span-2">
        <Label className="mb-2 block">Qualifying products (none selected = any product)</Label>
        <div className="max-h-40 space-y-2 overflow-y-auto rounded-lg border border-border p-3">
          {products.length ? (
            products.map((product) => (
              <label key={product.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={selectedProducts.has(product.id)}
                  onChange={(event) => {
                    const next = new Set(selectedProducts);
                    if (event.target.checked) next.add(product.id);
                    else next.delete(product.id);
                    onChange({ trigger_product_ids: [...next] });
                  }}
                />
                <span>{product.title}</span>
              </label>
            ))
          ) : (
            <span className="text-xs text-muted-foreground">No active qualifying products yet</span>
          )}
        </div>
      </div>
      <div className="md:col-span-2">
        <Label htmlFor="gwp-trigger-collections">Qualifying collection IDs (optional)</Label>
        <Input
          id="gwp-trigger-collections"
          value={(value.trigger_collection_ids ?? []).join(", ")}
          onChange={(event) => onChange({ trigger_collection_ids: csvIds(event.target.value) })}
          placeholder="Collection UUIDs, comma-separated"
        />
        <p className="mt-1 text-xs text-muted-foreground">
          Products from any selected collection qualify. Leave both trigger lists blank to apply to
          the whole basket.
        </p>
      </div>
      <div>
        <Label htmlFor="gwp-min-qty">Minimum qualifying quantity</Label>
        <Input
          id="gwp-min-qty"
          type="number"
          min={1}
          max={100}
          value={value.min_quantity ?? 1}
          onChange={(event) => onChange({ min_quantity: Number(event.target.value) })}
        />
      </div>
      <div>
        <Label htmlFor="gwp-gift-qty">Gift quantity per eligible order</Label>
        <Input
          id="gwp-gift-qty"
          type="number"
          min={1}
          max={5}
          value={value.gift_quantity ?? 1}
          onChange={(event) => onChange({ gift_quantity: Number(event.target.value) })}
        />
      </div>
      <div>
        <Label htmlFor="gwp-mode">Gift variant selection</Label>
        <select
          id="gwp-mode"
          className="w-full rounded-md border border-border bg-card p-2 text-sm"
          value={value.selection_mode ?? "automatic"}
          onChange={(event) =>
            onChange({ selection_mode: event.target.value as GiftCampaignFields["selection_mode"] })
          }
        >
          <option value="automatic">Automatic (eligible available SKU)</option>
          <option value="customer">Customer chooses an eligible SKU</option>
        </select>
        {value.selection_mode === "customer" ? (
          <p className="mt-1 text-xs text-amber-200">
            This requires the shopper gift chooser to send the selected SKU with both quote and
            order.
          </p>
        ) : null}
      </div>
      <div>
        <Label>Eligible membership tiers (none selected = all)</Label>
        <div className="mt-2 flex flex-wrap gap-3">
          {(["free", "plus", "pro", "elite"] as const).map((tier) => (
            <label key={tier} className="flex items-center gap-2 text-sm capitalize">
              <input
                type="checkbox"
                checked={(value.membership_tiers ?? []).includes(tier)}
                onChange={(event) => {
                  const next = new Set(value.membership_tiers ?? []);
                  if (event.target.checked) next.add(tier);
                  else next.delete(tier);
                  onChange({ membership_tiers: [...next] });
                }}
              />
              {tier}
            </label>
          ))}
        </div>
      </div>
      <div>
        <Label htmlFor="gwp-start">Campaign starts (optional)</Label>
        <Input
          id="gwp-start"
          type="datetime-local"
          value={localDatetime(value.starts_at)}
          onChange={(event) => onChange({ starts_at: fromLocalDatetime(event.target.value) })}
        />
      </div>
      <div>
        <Label htmlFor="gwp-end">Campaign ends (optional)</Label>
        <Input
          id="gwp-end"
          type="datetime-local"
          value={localDatetime(value.ends_at)}
          onChange={(event) => onChange({ ends_at: fromLocalDatetime(event.target.value) })}
        />
      </div>
      <div>
        <Label htmlFor="gwp-customer-cap">Per-customer gift-unit limit</Label>
        <Input
          id="gwp-customer-cap"
          type="number"
          min={1}
          max={100}
          value={value.per_customer_limit ?? ""}
          onChange={(event) => onChange({ per_customer_limit: capValue(event.target.value) })}
          placeholder="No limit"
        />
      </div>
      <div>
        <Label htmlFor="gwp-global-cap">Campaign gift-unit limit</Label>
        <Input
          id="gwp-global-cap"
          type="number"
          min={1}
          max={1000000}
          value={value.campaign_limit ?? ""}
          onChange={(event) => onChange({ campaign_limit: capValue(event.target.value) })}
          placeholder="No limit"
        />
      </div>
      <p className="md:col-span-2 text-xs text-muted-foreground">
        Prices are computed by the shared checkout quote. Gift units count toward shipping and
        physical stock reservation; campaign caps are enforced at order finalization.
      </p>
    </fieldset>
  );
}
