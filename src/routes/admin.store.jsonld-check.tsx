/**
 * Admin — JSON-LD validator UI. Backs the same rules as the MCP
 * `validate_product_jsonld` tool. Errors are hard-blocking; warnings
 * (e.g. FAQPage emitted without authored Q/A) may be acknowledged with a
 * checkbox to proceed. Admin only.
 */
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { validateProductJsonLdFn } from "@/lib/product-jsonld-validate.functions";
import { AlertTriangle, CheckCircle2, Loader2, ShieldAlert } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/admin/store/jsonld-check")({
  component: JsonLdCheckPage,
});

type ValidationResult = Awaited<ReturnType<typeof validateProductJsonLdFn>>;

function JsonLdCheckPage() {
  const validate = useServerFn(validateProductJsonLdFn);
  const [mode, setMode] = useState<"json" | "html">("json");
  const [text, setText] = useState("");
  const [ack, setAck] = useState(false);
  const [result, setResult] = useState<ValidationResult | null>(null);

  const m = useMutation({
    mutationFn: async () =>
      validate({
        data: mode === "json" ? { json: text } : { html: text },
      }) as Promise<ValidationResult>,
    onSuccess: (r) => {
      setResult(r);
      setAck(false);
    },
    onError: (e: any) => toast.error(e?.message ?? "Validation failed"),
  });

  const errors = result?.errors ?? [];
  const warnings = result?.warnings ?? [];
  const canProceed = result && errors.length === 0 && (warnings.length === 0 || ack);

  return (
    <div className="mx-auto max-w-3xl p-4 sm:p-6">
      <header className="mb-4">
        <h1 className="font-display text-2xl text-pearl">JSON-LD validator</h1>
        <p className="mt-1 text-sm text-emerald-200/70">
          Same rules as the <code>validate_product_jsonld</code> MCP tool. Errors block. Warnings
          require acknowledgement.
        </p>
      </header>

      <div className="mb-3 flex gap-2 text-xs">
        {(["json", "html"] as const).map((k) => (
          <button
            key={k}
            onClick={() => setMode(k)}
            className={`rounded-full px-3 py-1 ring-1 ${
              mode === k
                ? "bg-emerald-500/20 text-emerald-100 ring-emerald-400/40"
                : "bg-black/30 text-emerald-200/70 ring-emerald-900/40 hover:bg-black/50"
            }`}
          >
            {k === "json" ? "Paste JSON-LD" : "Paste HTML"}
          </button>
        ))}
      </div>

      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={
          mode === "json"
            ? '{ "@context": "https://schema.org", "@type": "FAQPage", ... }'
            : '<html>…<script type="application/ld+json">…</script>…</html>'
        }
        className="min-h-[220px] w-full rounded-2xl border border-emerald-900/40 bg-black/40 p-3 font-mono text-xs text-emerald-100"
      />

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          disabled={!text.trim() || m.isPending}
          onClick={() => m.mutate()}
          className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500 px-4 py-1.5 text-sm font-semibold text-emerald-950 hover:bg-emerald-400 disabled:opacity-40"
        >
          {m.isPending ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <ShieldAlert className="h-3.5 w-3.5" />
          )}
          Validate
        </button>
        {result && (
          <span className="text-xs text-emerald-200/70">
            Validated types: {result.validatedTypes.length ? result.validatedTypes.join(", ") : "—"}
          </span>
        )}
      </div>

      {result && (
        <div className="mt-4 space-y-3 text-sm">
          {errors.length > 0 ? (
            <div className="rounded-2xl border border-rose-500/50 bg-rose-500/10 p-3 text-rose-100">
              <div className="mb-2 flex items-center gap-1.5 font-semibold">
                <AlertTriangle className="h-4 w-4" /> Errors ({errors.length}) — blocking
              </div>
              <ul className="list-disc pl-5 text-xs">
                {errors.map((e, i) => (
                  <li key={i}>
                    <b>{e.type}</b>: missing {e.missing.join(", ") || "—"}
                    {e.detail ? ` · ${e.detail}` : ""}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-emerald-100">
              <div className="flex items-center gap-1.5 text-xs">
                <CheckCircle2 className="h-4 w-4" /> No blocking errors.
              </div>
            </div>
          )}

          {warnings.length > 0 && (
            <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3 text-amber-100">
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-semibold">
                  <AlertTriangle className="h-4 w-4" /> Warnings ({warnings.length}) —
                  acknowledgement required
                </div>
                <label className="inline-flex items-center gap-1.5 text-[11px]">
                  <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />
                  I've reviewed these
                </label>
              </div>
              <ul className="list-disc pl-5 text-xs">
                {warnings.map((w, i) => (
                  <li key={i}>
                    <b>{w.type}</b>: {w.detail ?? `missing ${w.missing.join(", ")}`}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="rounded-2xl border border-emerald-900/40 bg-black/30 p-3 text-xs text-emerald-200/80">
            {canProceed
              ? "✓ Safe to proceed."
              : "Fix errors" +
                (warnings.length ? " and acknowledge warnings" : "") +
                " before proceeding."}
          </div>
        </div>
      )}
    </div>
  );
}
