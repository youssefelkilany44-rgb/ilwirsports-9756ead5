/**
 * Spec 017 FR-017-60 — inline "add your number" step on the session page.
 *
 * join_session refuses with PHONE_REQUIRED when the player's profile has no
 * mobile number. Instead of an error toast, this bottom sheet opens right
 * where they tapped Join: a numeric keypad field, live validation, a saving
 * state, then "Join now" in the same sheet. No navigation, no reload.
 *
 * Mobile keyboard: type="tel" + inputMode="tel" + autoComplete="tel" gives
 * the phone keypad with "+" on iOS and Android, and lets the OS autofill the
 * device's own number. Enter / "Go" submits. The sheet (vaul) repositions
 * above the on-screen keyboard.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Loader2, Lock, Phone, ShieldCheck } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { saveMyPhone, validateMobileNumber } from "@/lib/my-phone.functions";
import { useI18n } from "@/lib/i18n";

type Stage = "edit" | "saving" | "saved";

export function AddPhoneToJoinSheet({
  open,
  onOpenChange,
  onSavedJoin,
  joining,
  feeLabel,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called when the player taps "Join now" after the number is saved. */
  onSavedJoin: () => void;
  joining: boolean;
  /** e.g. "MYR 5.00 per person" — shown on the join button for paid sessions. */
  feeLabel?: string | null;
}) {
  const { t } = useI18n();
  const save = useServerFn(saveMyPhone);
  const [raw, setRaw] = useState("");
  const [touched, setTouched] = useState(false);
  const [stage, setStage] = useState<Stage>("edit");
  const [serverError, setServerError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setStage((s) => (s === "saved" ? s : "edit"));
    setServerError(null);
    // Focus after the sheet animates in so iOS opens the keypad.
    const id = window.setTimeout(() => inputRef.current?.focus(), 320);
    return () => window.clearTimeout(id);
  }, [open]);

  const v = useMemo(() => (raw.trim() ? validateMobileNumber(raw) : null), [raw]);
  const showInvalid = touched && v && !v.ok;
  const canSave = !!v?.ok && stage === "edit";

  async function submit() {
    setTouched(true);
    if (!v?.ok || stage !== "edit") return;
    setStage("saving");
    setServerError(null);
    try {
      const r = await save({ data: { phone: raw } });
      if (!r.ok) {
        setServerError(r.message);
        setStage("edit");
        return;
      }
      setRaw(r.phone);
      setStage("saved");
      try {
        navigator.vibrate?.(12);
      } catch {
        /* haptics optional */
      }
    } catch {
      setServerError(t("sessions.phoneSheet.saveFailed"));
      setStage("edit");
    }
  }

  return (
    <Drawer open={open} onOpenChange={onOpenChange} shouldScaleBackground={false} repositionInputs>
      <DrawerContent
        data-testid="add-phone-sheet"
        className="border-gold/25 bg-[radial-gradient(120%_80%_at_50%_0%,rgba(212,168,87,0.14),transparent_55%),linear-gradient(180deg,#101315,#0B0D0F)] pb-[max(1.25rem,env(safe-area-inset-bottom))]"
      >
        <div className="relative mx-auto w-full max-w-md px-5 pt-4">
          {/* soft halo */}
          <div
            aria-hidden
            className="pointer-events-none absolute -top-10 left-1/2 h-40 w-40 -translate-x-1/2 rounded-full bg-emerald-glow/10 blur-3xl motion-safe:animate-pulse"
          />
          <div className="relative flex items-center gap-3">
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-gold/40 bg-gradient-to-br from-gold/25 to-emerald-core/10 shadow-[0_0_24px_rgba(212,168,87,0.25)]">
              {stage === "saved" ? (
                <Check className="h-6 w-6 text-emerald-glow" />
              ) : (
                <Phone className="h-6 w-6 text-gold" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-gold">
                {stage === "saved" ? t("sessions.phoneSheet.savedEyebrow") : t("sessions.phoneSheet.eyebrow")}
              </p>
              <DrawerTitle className="font-display text-lg font-bold leading-tight text-pearl">
                {stage === "saved" ? t("sessions.phoneSheet.savedTitle") : t("sessions.phoneSheet.title")}
              </DrawerTitle>
            </div>
          </div>
          <DrawerDescription className="relative mt-2 text-sm leading-relaxed text-mist">
            {stage === "saved" ? t("sessions.phoneSheet.savedBody") : t("sessions.phoneSheet.body")}
          </DrawerDescription>

          {stage !== "saved" ? (
            <form
              className="relative mt-4"
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                void submit();
              }}
            >
              <label htmlFor="join-phone" className="text-xs font-semibold uppercase tracking-wider text-mist">
                {t("sessions.phoneSheet.label")}
              </label>
              <div
                className={`mt-2 flex items-center gap-2 rounded-2xl border bg-black/40 px-4 transition-[border-color,box-shadow] duration-200 ${
                  showInvalid
                    ? "border-rose-500/60 shadow-[0_0_0_3px_rgba(244,63,94,0.12)]"
                    : v?.ok
                      ? "border-emerald-glow/60 shadow-[0_0_0_3px_rgba(54,211,153,0.14)]"
                      : "border-white/12 focus-within:border-gold/60 focus-within:shadow-[0_0_0_3px_rgba(212,168,87,0.14)]"
                }`}
              >
                <span className="text-sm font-semibold text-mist" aria-hidden>
                  🇲🇾
                </span>
                <input
                  ref={inputRef}
                  id="join-phone"
                  name="tel"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  enterKeyHint="done"
                  placeholder="012-345 6789"
                  value={raw}
                  maxLength={24}
                  disabled={stage === "saving"}
                  onChange={(e) => {
                    setRaw(e.target.value.replace(/[^\d+\-\s()]/g, ""));
                    setServerError(null);
                  }}
                  onBlur={() => setTouched(true)}
                  aria-invalid={showInvalid ? true : undefined}
                  aria-describedby="join-phone-help"
                  className="h-14 min-w-0 flex-1 bg-transparent font-mono text-lg tracking-wide text-pearl outline-none placeholder:text-mist/50"
                  data-testid="add-phone-input"
                />
                {v?.ok && <Check className="h-5 w-5 shrink-0 text-emerald-glow" aria-hidden />}
              </div>
              <p id="join-phone-help" className="mt-2 min-h-[1.25rem] text-xs" aria-live="polite">
                {serverError ? (
                  <span className="text-rose-300">{serverError}</span>
                ) : showInvalid && v && !v.ok ? (
                  <span className="text-rose-300">{v.message}</span>
                ) : v?.ok ? (
                  <span className="text-emerald-glow">
                    {t("sessions.phoneSheet.looksGood")} {v.e164}
                  </span>
                ) : (
                  <span className="text-mist">{t("sessions.phoneSheet.hint")}</span>
                )}
              </p>

              <button
                type="submit"
                disabled={!canSave}
                data-testid="add-phone-save"
                className="tap-44 mt-3 inline-flex h-14 w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-gold to-[#f0cf86] text-sm font-bold uppercase tracking-[0.22em] text-obsidian shadow-[0_10px_30px_-10px_rgba(212,168,87,0.7)] transition active:scale-[0.98] disabled:opacity-45 disabled:shadow-none motion-reduce:transition-none"
              >
                {stage === "saving" ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> {t("sessions.phoneSheet.saving")}
                  </>
                ) : (
                  t("sessions.phoneSheet.save")
                )}
              </button>
            </form>
          ) : (
            <div className="relative mt-4">
              <div className="flex items-center justify-between rounded-2xl border border-emerald-glow/40 bg-emerald-core/10 px-4 py-3">
                <span className="font-mono text-base text-pearl" data-testid="add-phone-saved-value">
                  {raw}
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-glow">
                  <ShieldCheck className="h-4 w-4" /> {t("sessions.phoneSheet.onProfile")}
                </span>
              </div>
              <button
                type="button"
                onClick={onSavedJoin}
                disabled={joining}
                data-testid="add-phone-join-now"
                className="tap-44 mt-3 inline-flex h-14 w-full items-center justify-center gap-2 rounded-full bg-gradient-to-r from-emerald-core to-emerald-glow text-sm font-bold uppercase tracking-[0.22em] text-obsidian shadow-[0_10px_30px_-10px_rgba(54,211,153,0.7)] transition active:scale-[0.98] disabled:opacity-60 motion-reduce:transition-none"
              >
                {joining ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {t("sessions.phoneSheet.joinNow")}
              </button>
              {feeLabel ? <p className="mt-2 text-center text-xs text-mist">{feeLabel}</p> : null}
            </div>
          )}

          <p className="relative mt-4 flex items-center justify-center gap-1.5 text-[11px] text-mist/80">
            <Lock className="h-3 w-3" /> {t("sessions.phoneSheet.privacy")}
          </p>
        </div>
      </DrawerContent>
    </Drawer>
  );
}
