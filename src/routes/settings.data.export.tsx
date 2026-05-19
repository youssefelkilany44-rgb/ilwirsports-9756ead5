import { useState } from "react";
import { createFileRoute, redirect, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Download, FileJson, Loader2, Sparkles } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useI18n } from "@/lib/i18n";
import { exportMyData } from "@/lib/account.functions";

export const Route = createFileRoute("/settings/data/export")({
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/login" });
  },
  head: () => ({ meta: [{ title: "Export my data · Settings — ILWIR" }] }),
  component: ExportPage,
});

function ExportPage() {
  const { t } = useI18n();
  const exportFn = useServerFn(exportMyData);
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    try {
      const data = await exportFn();
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `ilwir-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success("Export ready — downloaded.");
    } catch (e: any) {
      toast.error(e?.message ?? "Couldn't generate export.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative min-h-dvh bg-background pb-24">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[36vh]"
        style={{
          background:
            "radial-gradient(60% 60% at 50% 0%, oklch(0.42 0.12 160 / 0.28), transparent 70%)",
        }}
      />
      <header className="relative z-10 flex items-center gap-3 px-5 pt-5">
        <Link
          to="/settings/data"
          aria-label={t("settings.back")}
          className="grid h-9 w-9 place-items-center rounded-full border border-border bg-card/60 text-mist hover:text-pearl"
        >
          <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
        </Link>
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-glow">
            Your data
          </p>
          <h1 className="font-display text-2xl font-bold text-pearl">Export my data</h1>
        </div>
      </header>

      <main className="relative z-10 mt-4 space-y-4 px-5">
        <div className="rounded-2xl border border-border bg-card/50 p-5">
          <FileJson className="h-7 w-7 text-emerald-glow" />
          <p className="mt-3 font-display text-base text-pearl">A clean JSON of you</p>
          <p className="mt-2 text-[12px] leading-relaxed text-mist">
            We package your profile, session history, in-app notifications, blocks, and reports
            into a single JSON file. Generated on demand, downloaded straight to your device —
            nothing leaves your control.
          </p>
          <ul className="mt-4 space-y-2 text-[12px] text-mist">
            {[
              "Profile + identity",
              "Sport sessions you joined",
              "In-app notifications (last 500)",
              "Blocked users",
              "Reports you've submitted",
            ].map((x) => (
              <li key={x} className="flex items-center gap-2">
                <Sparkles className="h-3 w-3 text-emerald-glow" />
                {x}
              </li>
            ))}
          </ul>
        </div>

        <button
          type="button"
          onClick={run}
          disabled={busy}
          className="flex w-full items-center justify-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-6 py-3.5 font-display text-sm font-bold uppercase tracking-[0.2em] text-emerald-100 transition active:scale-[0.98] disabled:opacity-50"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
          {busy ? "Packaging…" : "Generate & download"}
        </button>
      </main>
    </div>
  );
}
