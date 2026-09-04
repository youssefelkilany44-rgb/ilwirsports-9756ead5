import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { listOfferEvaluations } from "@/lib/store-offers.functions";
import { formatMoney } from "@/lib/store-offers";

type EvalSortKey = "created_at" | "subtotal_cents" | "barakah_cents" | "volume_discount_cents";
type EvalCursor = { v: number | string; id: string } | null;

export function EvaluationsTable() {
  const listEvalsFn = useServerFn(listOfferEvaluations);
  const [offerId, setOfferId] = useState("");
  const [orderId, setOrderId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [outcome, setOutcome] = useState<"any" | "gift_hit" | "barakah" | "volume">("any");
  const [sortKey, setSortKey] = useState<EvalSortKey>("created_at");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [pages, setPages] = useState<any[][]>([]);
  const [cursor, setCursor] = useState<EvalCursor>(null);
  const [nextCursor, setNextCursor] = useState<EvalCursor>(null);
  const [loading, setLoading] = useState(false);

  // Debounced filter signature — resets pagination on change.
  const filterSig = useMemo(
    () => JSON.stringify({ offerId, orderId, from, to, outcome, sortKey, sortDir }),
    [offerId, orderId, from, to, outcome, sortKey, sortDir],
  );

  useEffect(() => {
    setPages([]);
    setCursor(null);
    setNextCursor(null);
  }, [filterSig]);

  useEffect(() => {
    let cancelled = false;
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const res: any = await listEvalsFn({
          data: {
            limit: 25,
            sort_key: sortKey,
            sort_dir: sortDir,
            offer_id: offerId.trim() || null,
            order_id: orderId.trim() || null,
            from: from || null,
            to: to || null,
            outcome,
            cursor,
          },
        });
        if (cancelled) return;
        setPages((prev) => (cursor ? [...prev, res.items ?? []] : [res.items ?? []]));
        setNextCursor(res.next_cursor ?? null);
      } catch (e: any) {
        if (!cancelled) toast.error(e?.message ?? "Failed to load evaluations");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [filterSig, cursor, listEvalsFn, sortKey, sortDir, offerId, orderId, from, to, outcome]);

  const rows = useMemo(() => pages.flat(), [pages]);

  const th = (key: EvalSortKey, label: string, align: "left" | "right" | "center" = "left") => (
    <th
      className={`p-1 text-${align} cursor-pointer select-none hover:text-pearl`}
      onClick={() => {
        if (sortKey === key) setSortDir(sortDir === "asc" ? "desc" : "asc");
        else {
          setSortKey(key);
          setSortDir("desc");
        }
      }}
    >
      {label}
      {sortKey === key ? (sortDir === "asc" ? " ▲" : " ▼") : ""}
    </th>
  );

  return (
    <div className="mt-6">
      <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-mist">
        Offer evaluations (audit) — {rows.length} loaded{nextCursor ? " · more available" : ""}
      </p>
      <div className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-5">
        <Input
          placeholder="Offer id contains…"
          value={offerId}
          onChange={(e) => setOfferId(e.target.value)}
        />
        <Input
          placeholder="Order id contains…"
          value={orderId}
          onChange={(e) => setOrderId(e.target.value)}
        />
        <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        <select
          className="rounded-md border border-border bg-card px-2 py-1 text-xs text-pearl"
          value={outcome}
          onChange={(e) => setOutcome(e.target.value as any)}
        >
          <option value="any">Any outcome</option>
          <option value="gift_hit">GWP hit only</option>
          <option value="barakah">Barakah &gt; 0</option>
          <option value="volume">Volume disc. &gt; 0</option>
        </select>
      </div>
      <div className="mt-2 max-h-96 overflow-y-auto">
        <table className="w-full text-xs">
          <thead className="text-mist">
            <tr>
              {th("created_at", "When")}
              <th className="p-1 text-left">Src</th>
              {th("subtotal_cents", "Subtotal", "right")}
              <th className="p-1 text-center">GWP hit</th>
              {th("barakah_cents", "Barakah", "right")}
              {th("volume_discount_cents", "Volume disc.", "right")}
              <th className="p-1 text-left">Gift variant</th>
              <th className="p-1 text-left">Order</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((e: any) => (
              <tr key={e.id} className="border-t border-white/5">
                <td className="p-1">{new Date(e.created_at).toLocaleString()}</td>
                <td className="p-1">{e.source}</td>
                <td className="p-1 text-right font-mono">{formatMoney(e.subtotal_cents)}</td>
                <td className="p-1 text-center">{e.gwp_reached ? "✓" : "—"}</td>
                <td className="p-1 text-right font-mono">{formatMoney(e.barakah_cents)}</td>
                <td className="p-1 text-right font-mono">{formatMoney(e.volume_discount_cents)}</td>
                <td className="p-1 font-mono text-[10px] text-mist">
                  {e.gwp_gift_variant_id ? e.gwp_gift_variant_id.slice(0, 8) : "—"}
                </td>
                <td className="p-1 font-mono text-[10px] text-mist">
                  {e.order_id ? e.order_id.slice(0, 8) : "—"}
                </td>
              </tr>
            ))}
            {rows.length === 0 && !loading && (
              <tr>
                <td
                  colSpan={8}
                  className="p-6 text-center text-sm text-mist"
                  data-testid="evaluations-empty-message"
                >
                  {offerId || orderId || from || to || outcome !== "any"
                    ? "No evaluations match the active filters."
                    : "No evaluations yet. Offers are evaluated live when customers view cart or checkout."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="mt-2 flex items-center justify-between">
        <span className="text-[10px] text-mist">{loading ? "Loading…" : ""}</span>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!nextCursor || loading}
          onClick={() => setCursor(nextCursor)}
        >
          {nextCursor ? "Load more" : "End of results"}
        </Button>
      </div>
    </div>
  );
}

function GiftStockWarning({
  variants,
  pinnedId,
  rotation,
  orderIdSeedHint,
}: {
  variants: any[];
  pinnedId: string | null;
  rotation: string[];
  orderIdSeedHint?: string;
}) {
  if (!variants.length) return null;
  const byId = new Map(variants.map((v) => [v.id, v]));
  const pinned = pinnedId ? byId.get(pinnedId) : null;
  const pinnedOOS = !!pinned && (pinned.stock ?? 0) <= 0;
  const rotationInStock = rotation
    .map((id) => byId.get(id))
    .filter((v) => v && (v.stock ?? 0) > 0) as any[];
  const cheapestInStock = variants
    .filter((v) => (v.stock ?? 0) > 0)
    .sort((a, b) => (a.price_cents ?? 0) - (b.price_cents ?? 0))[0];

  if (!pinnedOOS && rotation.length === 0) return null;
  const fallback =
    (rotationInStock[0] && {
      label: `rotation → ${[rotationInStock[0].size, rotationInStock[0].color].filter(Boolean).join(" / ") || rotationInStock[0].id.slice(0, 8)}`,
      source: "rotation",
    }) ||
    (cheapestInStock && {
      label: `cheapest in-stock → ${[cheapestInStock.size, cheapestInStock.color].filter(Boolean).join(" / ") || cheapestInStock.id.slice(0, 8)}`,
      source: "auto",
    }) ||
    null;

  if (!pinnedOOS && rotation.length > 0 && rotationInStock.length === rotation.length) {
    return (
      <div className="md:col-span-2 rounded-lg border border-border bg-emerald-900/10 p-3 text-[11px] text-muted-foreground">
        Rotation pool healthy · {rotationInStock.length} variants in stock.
      </div>
    );
  }

  return (
    <div className="md:col-span-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-[12px] text-amber-100">
      <p className="font-semibold">
        {pinnedOOS
          ? "⚠ Pinned free-gift variant is out of stock"
          : "⚠ Some rotation variants are out of stock"}
      </p>
      <p className="mt-1 text-amber-100/80">
        Checkout will fall back to:{" "}
        <b>{fallback ? fallback.label : "no in-stock candidate — free gift will NOT be added"}</b>
        {orderIdSeedHint ? " (rotation pick is deterministic per order id)." : "."}
      </p>
      {rotation.length > 0 && (
        <p className="mt-1 text-[11px] text-amber-100/70">
          In stock in rotation: {rotationInStock.length} / {rotation.length}
        </p>
      )}
    </div>
  );
}
