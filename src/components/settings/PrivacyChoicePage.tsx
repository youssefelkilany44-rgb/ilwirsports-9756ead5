import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, Check, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useUserId } from "@/hooks/use-user-id";
import { toast } from "sonner";
import { useI18n } from "@/lib/i18n";

export interface ChoiceOption {
  value: string;
  label: string;
  hint?: string;
}

interface Props {
  column: string;
  eyebrow: string;
  title: string;
  options: ChoiceOption[];
  defaultValue: string;
}

/** Reusable single-choice settings page that persists to profiles_private. */
export function PrivacyChoicePage({ column, eyebrow, title, options, defaultValue }: Props) {
  const { t } = useI18n();
  const [userId, setUserId] = useState<string | null>(null);
  const [value, setValue] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      const { data: sess } = await supabase.auth.getSession();
      const uid = sess.session?.user.id ?? null;
      if (!uid) return;
      setUserId(uid);
      const { data } = await supabase
        .from("profiles_private")
        .select(column)
        .eq("id", uid)
        .maybeSingle();
      setValue(((data as any)?.[column] as string) ?? defaultValue);
    })();
  }, [column, defaultValue]);

  async function choose(next: string) {
    if (!userId || saving || next === value) return;
    const prev = value;
    setValue(next);
    setSaving(true);
    const { error } = await supabase
      .from("profiles_private")
      .update({ [column]: next } as any)
      .eq("id", userId);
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
          to="/settings/privacy"
          aria-label={t("settings.back")}
          className="grid h-9 w-9 place-items-center rounded-full border border-border bg-card/60 text-mist hover:text-pearl"
        >
          <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
        </Link>
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-glow">
            {eyebrow}
          </p>
          <h1 className="font-display text-2xl font-bold text-pearl">{title}</h1>
        </div>
      </header>

      <main className="relative z-10 mt-4 space-y-2 px-5">
        {value === null ? (
          <div className="grid place-items-center py-12 text-mist">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        ) : (
          options.map((o) => {
            const active = o.value === value;
            return (
              <button
                key={o.value}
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
                  {o.hint && <p className="mt-1 text-[11px] text-mist">{o.hint}</p>}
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
