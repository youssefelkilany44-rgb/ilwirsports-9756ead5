/**
 * Phase C — inline "player category" step on the session page.
 *
 * join_session refuses with CATEGORY_RESTRICTED on a men/women session when
 * the player has no category on their profile. Instead of a dead-end toast,
 * this sheet opens where they tapped Join: it reads their category, lets them
 * set it once (one tap), and joins in the same motion. When a category is
 * already set and still refused, it says so plainly — no retry loop.
 */
import { useEffect, useState } from "react";
import { Loader2, Lock, Users2 } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { getMyCategory, saveMyCategory, type PlayerCategory } from "@/lib/my-category.functions";
import { useI18n } from "@/lib/i18n";

type Stage = "loading" | "pick" | "saving" | "mismatch" | "unavailable";

export function SetCategoryToJoinSheet({
  open,
  onOpenChange,
  onSavedJoin,
  joining,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called once the category is saved — the route re-runs join. */
  onSavedJoin: () => void;
  joining: boolean;
}) {
  const { t } = useI18n();
  const read = useServerFn(getMyCategory);
  const save = useServerFn(saveMyCategory);
  const [stage, setStage] = useState<Stage>("loading");
  const [message, setMessage] = useState<string | null>(null);
  const [checkAttempt, setCheckAttempt] = useState(0);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setStage("loading");
    setMessage(null);
    read()
      .then((r) => {
        if (cancelled) return;
        if (!r.known) {
          setMessage(t("sessions.categorySheet.checkFailed"));
          setStage("unavailable");
          return;
        }
        setStage(r.category ? "mismatch" : "pick");
      })
      .catch(() => {
        if (cancelled) return;
        setMessage(t("sessions.categorySheet.checkFailed"));
        setStage("unavailable");
      });
    return () => {
      cancelled = true;
    };
  }, [open, read, checkAttempt, t]);

  async function choose(category: PlayerCategory) {
    if (stage !== "pick") return;
    setStage("saving");
    setMessage(null);
    try {
      const r = await save({ data: { category } });
      if (r.ok) {
        try {
          navigator.vibrate?.(12);
        } catch {
          /* haptics optional */
        }
        onSavedJoin();
        return;
      }
      if (r.code === "already_set") {
        setStage("mismatch");
        return;
      }
      setMessage(r.message);
      setStage("unavailable");
    } catch {
      setMessage(t("sessions.categorySheet.saveFailed"));
      setStage("unavailable");
    }
  }

  const busy = stage === "saving" || joining;

  return (
    <Drawer open={open} onOpenChange={onOpenChange} shouldScaleBackground={false}>
      <DrawerContent
        data-testid="set-category-sheet"
        className="border-gold/25 bg-[radial-gradient(120%_80%_at_50%_0%,rgba(212,168,87,0.14),transparent_55%),linear-gradient(180deg,#101315,#0B0D0F)] pb-[max(1.25rem,env(safe-area-inset-bottom))]"
      >
        <div className="relative mx-auto w-full max-w-md px-5 pt-4">
          <div className="relative flex items-center gap-3">
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-gold/40 bg-gradient-to-br from-gold/25 to-emerald-core/10">
              <Users2 className="h-6 w-6 text-gold" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-gold">
                {t("sessions.categorySheet.eyebrow")}
              </p>
              <DrawerTitle className="font-display text-lg font-bold leading-tight text-pearl">
                {stage === "mismatch" ? t("sessions.categorySheet.mismatchTitle") : t("sessions.categorySheet.title")}
              </DrawerTitle>
            </div>
          </div>
          <DrawerDescription className="relative mt-2 text-sm leading-relaxed text-mist">
            {stage === "mismatch" ? t("sessions.categorySheet.mismatchBody") : t("sessions.categorySheet.body")}
          </DrawerDescription>

          {stage === "loading" ? (
            <div role="status" aria-live="polite" className="mt-5 flex items-center justify-center gap-2 text-sm text-mist">
              <Loader2 className="h-4 w-4 animate-spin" /> {t("sessions.categorySheet.checking")}
            </div>
          ) : stage === "mismatch" ? (
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="tap-44 mt-5 inline-flex h-14 w-full items-center justify-center rounded-full border border-white/15 bg-white/5 text-sm font-bold uppercase tracking-[0.22em] text-pearl"
            >
              {t("sessions.categorySheet.close")}
            </button>
          ) : stage === "unavailable" ? (
            <div role="alert" className="mt-5 space-y-4">
              <p className="text-center text-sm text-rose-300">
                {message ?? t("sessions.categorySheet.checkFailed")}
              </p>
              <button
                type="button"
                onClick={() => setCheckAttempt((attempt) => attempt + 1)}
                className="tap-44 inline-flex h-14 w-full items-center justify-center rounded-full border border-gold/40 bg-gold/10 text-sm font-bold uppercase tracking-[0.15em] text-pearl"
              >
                {t("sessions.categorySheet.retryCheck")}
              </button>
            </div>
          ) : (
            <>
              <div className="mt-5 grid grid-cols-2 gap-3">
                {(["male", "female"] as const).map((g) => (
                  <button
                    key={g}
                    type="button"
                    disabled={busy}
                    onClick={() => void choose(g)}
                    data-testid={`set-category-${g}`}
                    className="tap-44 flex h-16 items-center justify-center gap-2 rounded-2xl border border-white/12 bg-white/5 text-sm font-bold uppercase tracking-[0.18em] text-pearl transition hover:border-emerald-glow/50 active:scale-[0.98] disabled:opacity-50 motion-reduce:transition-none"
                  >
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
                    {g === "male" ? t("sessions.categorySheet.men") : t("sessions.categorySheet.women")}
                  </button>
                ))}
              </div>
              <p className="mt-2 min-h-[1.25rem] text-center text-xs" aria-live="polite">
                {message ? <span className="text-rose-300">{message}</span> : null}
              </p>
            </>
          )}

          <p className="relative mt-3 flex items-center justify-center gap-1.5 text-[11px] text-mist/80">
            <Lock className="h-3 w-3" /> {t("sessions.categorySheet.privacy")}
          </p>
        </div>
      </DrawerContent>
    </Drawer>
  );
}
