import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { setMyWishlistAlertPreferences } from "@/lib/wishlist-alert-preferences.functions";
type Prefs = { back_in_stock: boolean; price_drop: boolean; low_stock: boolean };
const options = [
  ["back_in_stock", "Back in stock"],
  ["price_drop", "Price drops"],
  ["low_stock", "Low stock"],
] as const;
export function WishlistAlertPreferences({
  id,
  prefs,
  onSaved,
}: {
  id: string;
  prefs: unknown;
  onSaved: () => void;
}) {
  const v = prefs && typeof prefs === "object" ? (prefs as Record<string, unknown>) : {};
  const confirmed = v.confirmed === true;
  const [expanded, setExpanded] = useState(false);
  const [draft, setDraft] = useState<Prefs>({
    back_in_stock: confirmed && v.back_in_stock === true,
    price_drop: confirmed && v.price_drop === true,
    low_stock: confirmed && v.low_stock === true,
  });
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const save = useServerFn(setMyWishlistAlertPreferences);
  async function commit() {
    setBusy(true);
    setMessage("");
    try {
      await save({ data: { id, preferences: draft } });
      setMessage("Preferences saved. Delivery also requires verified email and marketing consent.");
      onSaved();
    } catch {
      setMessage("Preferences were not confirmed. Try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mt-3 rounded-lg border border-border p-3">
      <button
        type="button"
        className="min-h-11 w-full text-left text-xs font-semibold text-pearl"
        aria-expanded={expanded}
        onClick={() => setExpanded((x) => !x)}
      >
        Email alerts ·{" "}
        {confirmed && options.some(([k]) => v[k] === true) ? "Item preferences enabled" : "Off"}
      </button>
      {expanded && (
        <div className="space-y-2">
          <p className="text-xs text-mist">
            Choose alerts for this item. Saving an item alone does not subscribe you. Marketing
            consent and verified email are required separately.
          </p>
          {options.map(([k, label]) => (
            <label key={k} className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={draft[k]}
                disabled={busy}
                onChange={(e) => setDraft((old) => ({ ...old, [k]: e.target.checked }))}
              />
              {label}
            </label>
          ))}
          <button
            type="button"
            className="min-h-11 rounded-lg border border-border px-3 text-xs font-semibold disabled:opacity-50"
            disabled={busy}
            onClick={() => void commit()}
          >
            {busy ? "Saving…" : "Save alert preferences"}
          </button>
          {message && (
            <p role="status" className="text-xs text-mist">
              {message}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
