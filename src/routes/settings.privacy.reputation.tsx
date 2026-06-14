import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ArrowLeft, Check, Loader2 } from "lucide-react";
import { requireAuthClient } from "@/lib/require-auth-client";
import { supabase } from "@/integrations/supabase/client";
import { useUserId } from "@/hooks/use-user-id";
import { toast } from "sonner";

export const Route = createFileRoute("/settings/privacy/reputation")({
  beforeLoad: () => requireAuthClient(),
  head: () => ({ meta: [{ title: "Reputation radar · Settings — ILWIR" }] }),
  component: ReputationVisibilityPage,
});

const OPTS: Array<{ value: boolean; label: string; hint: string }> = [
  { value: true, label: "Public", hint: "Show your athletic reputation hexagon on your profile." },
  { value: false, label: "Private", hint: "Only you can see your reputation radar." },
];

function ReputationVisibilityPage() {
  const uid = useUserId();
  const [value, setValue] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!uid) return;
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from("profiles_private")
        .select("reputation_public")
        .eq("id", uid)
        .maybeSingle();
      if (cancelled) return;
      setValue((data as any)?.reputation_public ?? true);
    })();
    return () => { cancelled = true; };
  }, [uid]);

  async function choose(next: boolean) {
    if (!uid || saving || next === value) return;
    const prev = value;
    setValue(next);
    setSaving(true);
    const { error } = await supabase
      .from("profiles_private")
      .update({ reputation_public: next } as any)
      .eq("id", uid);
    setSaving(false);
    if (error) {
      setValue(prev);
      toast.error("Couldn't save.");
      return;
    }
    toast.success("Saved.");
  }

  return (
    <div className="relative min-h-dvh bg-background pb-24">
      <header className="relative z-10 flex items-center gap-3 px-5 pt-5">
        <Link
          to="/settings/privacy"
          aria-label="Back"
          className="grid h-9 w-9 place-items-center rounded-full border border-border bg-card/60 text-mist hover:text-pearl"
        >
          <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
        </Link>
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-glow">Privacy</p>
          <h1 className="font-display text-2xl font-bold text-pearl">Reputation radar</h1>
        </div>
      </header>

      <main className="relative z-10 mt-4 space-y-2 px-5">
        {value === null ? (
          <div className="grid place-items-center py-12 text-mist">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        ) : (
          OPTS.map((o) => {
            const active = o.value === value;
            return (
              <button
                key={String(o.value)}
                type="button"
                onClick={() => choose(o.value)}
                className={`flex w-full items-start justify-between gap-3 rounded-2xl border px-5 py-4 text-left transition active:scale-[0.99] ${
                  active
                    ? "border-emerald-400/40 bg-emerald-400/10"
                    : "border-border bg-card/50 hover:border-emerald-400/20"
                }`}
              >
                <div className="min-w-0">
                  <p className="font-display text-sm text-pearl">{o.label}</p>
                  <p className="mt-1 text-[11px] text-mist">{o.hint}</p>
                </div>
                {active && (
                  <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-emerald-400/20 text-emerald-200">
                    <Check className="h-3.5 w-3.5" />
                  </span>
                )}
              </button>
            );
          })
        )}
      </main>
    </div>
  );
}
