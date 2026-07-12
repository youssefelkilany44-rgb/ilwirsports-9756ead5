/**
 * HostAttendanceSettings — host-only inline card for Smart Attendance knobs:
 *   - Playable minimum (`min_confirmed`)
 *   - Auto-release unconfirmed seats (`auto_release_unconfirmed`)
 * Both feed the existing reminder cron's host-summary + auto-release logic.
 */
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ShieldCheck, Save, Loader2 } from "lucide-react";
import { updateSessionAttendanceSettings } from "@/lib/session-attendance.functions";

export function HostAttendanceSettings({
  sessionId,
  capacity,
  initialMinConfirmed,
  initialAutoRelease,
}: {
  sessionId: string;
  capacity: number | null;
  initialMinConfirmed: number | null;
  initialAutoRelease: boolean;
}) {
  const submit = useServerFn(updateSessionAttendanceSettings);
  const [minStr, setMinStr] = useState<string>(
    initialMinConfirmed != null ? String(initialMinConfirmed) : "",
  );
  const [autoRelease, setAutoRelease] = useState<boolean>(initialAutoRelease);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    const a = initialMinConfirmed != null ? String(initialMinConfirmed) : "";
    setDirty(minStr !== a || autoRelease !== initialAutoRelease);
  }, [minStr, autoRelease, initialMinConfirmed, initialAutoRelease]);

  const defaultMin = capacity ? Math.ceil(capacity / 2) : null;

  function impactText(parsed: number | null, release: boolean): string {
    const lines: string[] = [];
    if (parsed == null)
      lines.push("• No playable minimum set — we won't send a low-roster heads-up.");
    else
      lines.push(
        `• You'll get one calm heads-up about 3 hours before kickoff if fewer than ${parsed} players have confirmed.`,
      );
    lines.push(
      release
        ? "• At kickoff, seats from players who never replied free up so your waitlist can step in."
        : "• At kickoff, unreplied seats stay reserved (no auto-release).",
    );
    return lines.join("\n");
  }

  async function onSave() {
    if (busy) return;
    const parsed = minStr.trim() === "" ? null : Number(minStr);
    if (parsed != null && (!Number.isFinite(parsed) || parsed < 0)) {
      toast.error("Playable minimum must be 0 or higher.");
      return;
    }
    if (parsed != null && capacity != null && parsed > capacity) {
      toast.error(`Playable minimum can't exceed capacity (${capacity}).`);
      return;
    }
    const ok =
      typeof window === "undefined"
        ? true
        : window.confirm(`Save attendance settings?\n\n${impactText(parsed, autoRelease)}`);
    if (!ok) return;
    setBusy(true);
    try {
      const res = await submit({
        data: {
          session_id: sessionId,
          min_confirmed: parsed,
          auto_release_unconfirmed: autoRelease,
        },
      });
      if (!res?.ok) {
        const code = res?.error ?? "UNKNOWN";
        const msg =
          code === "OVER_CAPACITY"
            ? `Playable minimum can't exceed capacity${capacity != null ? ` (${capacity})` : ""}.`
            : code === "FORBIDDEN"
              ? "Only the session host can change these settings."
              : code === "NOT_FOUND"
                ? "Session no longer exists."
                : `Save failed (${code}).`;
        toast.error("Couldn't save attendance settings", { description: msg });
        return;
      }
      toast.success("Attendance settings saved — reminders will use these.");
      setDirty(false);
    } catch (err: any) {
      // Surface the exact server/Zod/Postgres message immediately.
      const detail =
        err?.message ||
        err?.cause?.message ||
        (typeof err === "string" ? err : "Unknown server error");
      toast.error("Save failed", { description: detail });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-label="Attendance settings"
      className="rounded-3xl border border-border bg-card p-4"
    >
      <div className="flex items-center gap-2">
        <ShieldCheck className="h-4 w-4 text-emerald-glow" aria-hidden />
        <h3 className="font-display text-sm font-bold text-pearl">Attendance settings</h3>
      </div>
      <p className="mt-1 text-[11px] leading-relaxed text-mist">
        Two calm knobs — everything else runs itself. You'll only hear from us if the roster really
        needs your attention.
      </p>

      <div className="mt-4 space-y-4">
        <label className="block">
          <span className="text-[10px] font-bold uppercase tracking-wider text-mist">
            Playable minimum {defaultMin != null && `(default ${defaultMin})`}
          </span>
          <input
            type="number"
            inputMode="numeric"
            min={0}
            max={capacity ?? undefined}
            value={minStr}
            onChange={(e) => setMinStr(e.target.value)}
            placeholder={defaultMin != null ? `e.g. ${defaultMin}` : "Any"}
            className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-pearl placeholder:text-mist/60 focus:border-emerald-glow focus:outline-none"
            aria-describedby="min-confirmed-help"
          />
          <span
            id="min-confirmed-help"
            className="mt-1 block text-[10px] leading-relaxed text-mist"
          >
            We only ping you if confirmed players drop below this — one calm summary about 3 hours
            before kickoff, never spam.
          </span>
        </label>

        <div className="flex items-start justify-between gap-3 rounded-2xl border border-border bg-background/40 p-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-pearl">Auto-release unconfirmed seats</p>
            <p className="mt-0.5 text-[10px] leading-relaxed text-mist">
              At kickoff we quietly free seats from players who never replied, so your waitlist can
              step in. Only runs when there is a waitlist — otherwise seats stay put.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={autoRelease}
            onClick={() => setAutoRelease((v) => !v)}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-glow ${autoRelease ? "bg-emerald-core" : "bg-border"}`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-pearl transition motion-reduce:transition-none ${autoRelease ? "translate-x-5" : "translate-x-0.5"}`}
            />
          </button>
        </div>

        {dirty && (
          <pre
            aria-live="polite"
            className="whitespace-pre-wrap rounded-2xl border border-emerald-core/30 bg-emerald-core/5 p-3 font-sans text-[11px] leading-relaxed text-emerald-100"
          >
            {impactText(minStr.trim() === "" ? null : Number(minStr), autoRelease)}
          </pre>
        )}

        <button
          type="button"
          onClick={onSave}
          disabled={!dirty || busy}
          className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-2xl bg-emerald-core text-sm font-bold text-pearl transition hover:bg-emerald-core/90 disabled:opacity-50"
        >
          {busy ? (
            <Loader2 className="h-4 w-4 animate-spin motion-reduce:[animation:none]" aria-hidden />
          ) : (
            <Save className="h-4 w-4" aria-hidden />
          )}
          Save settings
        </button>
      </div>
    </section>
  );
}
