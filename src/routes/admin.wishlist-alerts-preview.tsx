import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  renderWishlistAlertPreview,
  sendWishlistAlertPreview,
  listWishlistAlertPreviewAudit,
  listInvalidProductUrlBlocks,
  type AuditRow,
  type BlockRow,
  type PreviewResult,
  type WishlistAlertKind,
} from "@/lib/admin/wishlist-alert-preview.functions";

export const Route = createFileRoute("/admin/wishlist-alerts-preview")({
  head: () => ({
    meta: [
      { title: "Wishlist Alerts Preview · Admin · ILWIR" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: WishlistAlertsPreviewPage,
});

const KINDS: { value: WishlistAlertKind; label: string }[] = [
  { value: "back_in_stock", label: "Back in stock" },
  { value: "price_drop", label: "Price drop" },
  { value: "low_stock", label: "Low stock" },
];

function WishlistAlertsPreviewPage() {
  const renderFn = useServerFn(renderWishlistAlertPreview);
  const sendFn = useServerFn(sendWishlistAlertPreview);
  const listAuditFn = useServerFn(listWishlistAlertPreviewAudit);
  const listBlocksFn = useServerFn(listInvalidProductUrlBlocks);

  const [slug, setSlug] = useState("sample-product");
  const [title, setTitle] = useState("Sample product");
  const [recipient, setRecipient] = useState("");
  const [previews, setPreviews] = useState<Record<WishlistAlertKind, PreviewResult | null>>({
    back_in_stock: null,
    price_drop: null,
    low_stock: null,
  });
  const [busy, setBusy] = useState<WishlistAlertKind | "all" | null>(null);
  const [audit, setAudit] = useState<AuditRow[]>([]);
  const [blocks, setBlocks] = useState<BlockRow[]>([]);

  const refreshLogs = useCallback(async () => {
    try {
      const [a, b] = await Promise.all([listAuditFn({}), listBlocksFn({})]);
      setAudit(a);
      setBlocks(b);
    } catch (e: any) {
      toast.error(e?.message ?? "Failed to load logs");
    }
  }, [listAuditFn, listBlocksFn]);

  useEffect(() => {
    void refreshLogs();
  }, [refreshLogs]);

  async function loadPreview(kind: WishlistAlertKind) {
    setBusy(kind);
    try {
      const res = await renderFn({ data: { kind, slug, title } });
      setPreviews((prev) => ({ ...prev, [kind]: res }));
      void refreshLogs();
    } catch (e: any) {
      toast.error(e?.message ?? "Failed to render preview");
    } finally {
      setBusy(null);
    }
  }

  async function loadAll() {
    setBusy("all");
    try {
      const results = await Promise.all(
        KINDS.map((k) => renderFn({ data: { kind: k.value, slug, title } })),
      );
      setPreviews({
        back_in_stock: results[0]!,
        price_drop: results[1]!,
        low_stock: results[2]!,
      });
      void refreshLogs();
    } catch (e: any) {
      toast.error(e?.message ?? "Failed to render previews");
    } finally {
      setBusy(null);
    }
  }

  async function resend(kind: WishlistAlertKind) {
    if (!recipient) {
      toast.error("Enter a recipient email first");
      return;
    }
    setBusy(kind);
    try {
      const res = await sendFn({ data: { kind, recipientEmail: recipient, slug, title } });
      if (res.sent) toast.success(`Sent ${kind} to ${recipient}`);
      else toast.error(`Not sent: ${res.reason}`);
      void refreshLogs();
    } catch (e: any) {
      toast.error(e?.message ?? "Failed to send");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="min-h-dvh bg-background text-emerald-50">
      <header className="border-b border-emerald-900/30 px-6 py-5">
        <h1 className="text-xl font-semibold">Wishlist Alerts Preview</h1>
        <p className="mt-1 text-sm text-emerald-200/70">
          Render and resend sample stock/price alert emails. Every rendered product link is
          validated to use <code>/product/{`{slug}`}</code>.
        </p>
      </header>

      <section className="grid gap-4 px-6 py-6 md:grid-cols-3">
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-emerald-200/70">Product slug</span>
          <input
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
            className="rounded-md border border-emerald-900/40 bg-black/40 px-3 py-2 text-sm"
            placeholder="sample-product"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-emerald-200/70">Product title</span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="rounded-md border border-emerald-900/40 bg-black/40 px-3 py-2 text-sm"
            placeholder="Sample product"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-emerald-200/70">Recipient (for resend)</span>
          <input
            type="email"
            value={recipient}
            onChange={(e) => setRecipient(e.target.value)}
            className="rounded-md border border-emerald-900/40 bg-black/40 px-3 py-2 text-sm"
            placeholder="you@example.com"
          />
        </label>
      </section>

      <div className="flex flex-wrap gap-3 px-6">
        <button
          type="button"
          onClick={loadAll}
          disabled={busy !== null}
          className="rounded-full bg-amber-400 px-4 py-2 text-sm font-semibold text-black disabled:opacity-60"
        >
          {busy === "all" ? "Rendering…" : "Render all three"}
        </button>
      </div>

      <div className="space-y-6 px-6 py-6">
        {KINDS.map(({ value, label }) => {
          const preview = previews[value];
          return (
            <article key={value} className="rounded-2xl border border-emerald-900/30 bg-black/30">
              <header className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-900/30 px-4 py-3">
                <div>
                  <h2 className="text-base font-semibold">{label}</h2>
                  {preview && (
                    <p className="mt-0.5 text-xs text-emerald-200/70">
                      Subject: <span className="text-emerald-100">{preview.subject}</span>
                      {" · "}
                      Link:{" "}
                      <a
                        href={preview.productUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-amber-300 underline"
                      >
                        {preview.productUrl}
                      </a>
                    </p>
                  )}
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => loadPreview(value)}
                    disabled={busy !== null}
                    className="rounded-md border border-emerald-500/40 px-3 py-1.5 text-xs font-medium text-emerald-100 disabled:opacity-60"
                  >
                    {busy === value ? "Working…" : "Render"}
                  </button>
                  <button
                    type="button"
                    onClick={() => resend(value)}
                    disabled={busy !== null || !recipient}
                    className="rounded-md bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-black disabled:opacity-60"
                  >
                    Send sample
                  </button>
                </div>
              </header>
              <div className="p-4">
                {preview ? (
                  <iframe
                    title={`${label} preview`}
                    srcDoc={preview.html}
                    className="h-[520px] w-full rounded-md border border-emerald-900/30 bg-white"
                  />
                ) : (
                  <p className="text-sm text-emerald-200/60">Click Render to load a preview.</p>
                )}
              </div>
            </article>
          );
        })}
      </div>

      <section className="border-t border-emerald-900/30 px-6 py-6">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold">Blocked sends (invalid product URL)</h2>
          <button
            type="button"
            onClick={() => void refreshLogs()}
            className="rounded-md border border-emerald-500/40 px-3 py-1 text-xs text-emerald-100"
          >
            Refresh
          </button>
        </div>
        {blocks.length === 0 ? (
          <p className="text-sm text-emerald-200/60">No blocked sends. ✅</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-emerald-900/30">
            <table className="w-full text-left text-xs">
              <thead className="bg-black/40 text-emerald-200/70">
                <tr>
                  <th className="px-3 py-2">When</th>
                  <th className="px-3 py-2">Template</th>
                  <th className="px-3 py-2">Recipient</th>
                  <th className="px-3 py-2">Offending value</th>
                </tr>
              </thead>
              <tbody>
                {blocks.map((b) => (
                  <tr key={b.id} className="border-t border-emerald-900/20">
                    <td className="px-3 py-2 whitespace-nowrap">
                      {new Date(b.created_at).toLocaleString()}
                    </td>
                    <td className="px-3 py-2">{b.template_name}</td>
                    <td className="px-3 py-2">{b.recipient_email ?? "—"}</td>
                    <td className="px-3 py-2 font-mono text-amber-300">
                      {b.offending_value ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="border-t border-emerald-900/30 px-6 py-6">
        <h2 className="mb-3 text-base font-semibold">Preview / resend audit trail</h2>
        {audit.length === 0 ? (
          <p className="text-sm text-emerald-200/60">No audit entries yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-emerald-900/30">
            <table className="w-full text-left text-xs">
              <thead className="bg-black/40 text-emerald-200/70">
                <tr>
                  <th className="px-3 py-2">When</th>
                  <th className="px-3 py-2">Action</th>
                  <th className="px-3 py-2">Kind</th>
                  <th className="px-3 py-2">Slug</th>
                  <th className="px-3 py-2">Product URL</th>
                  <th className="px-3 py-2">Recipient</th>
                  <th className="px-3 py-2">Result</th>
                </tr>
              </thead>
              <tbody>
                {audit.map((a) => (
                  <tr key={a.id} className="border-t border-emerald-900/20">
                    <td className="px-3 py-2 whitespace-nowrap">
                      {new Date(a.created_at).toLocaleString()}
                    </td>
                    <td className="px-3 py-2">{a.action}</td>
                    <td className="px-3 py-2">{a.kind}</td>
                    <td className="px-3 py-2 font-mono">{a.product_slug}</td>
                    <td className="px-3 py-2">
                      <a
                        href={a.product_url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-amber-300 underline"
                      >
                        {a.product_url}
                      </a>
                    </td>
                    <td className="px-3 py-2">{a.recipient_email ?? "—"}</td>
                    <td className="px-3 py-2">
                      <span
                        className={
                          a.result === "sent" || a.result === "rendered"
                            ? "text-emerald-300"
                            : "text-rose-300"
                        }
                      >
                        {a.result}
                      </span>
                      {a.reason ? (
                        <span className="ml-1 text-emerald-200/60">({a.reason})</span>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
