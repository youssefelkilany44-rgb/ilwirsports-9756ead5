/**
 * 022 / lane DX / T150 (FR-077) — the diagnostics card.
 *
 * The admin diagnostic panels each invented their own layout: a raw millisecond
 * number with no threshold, a stack trace, and no answer to "is this bad?" and
 * "what do I do?". A staff member reading "1240" has to know what 1240 means.
 *
 * This card is the one shape for every diagnostic: a plain-language name, a
 * status chip, a value with its threshold, and — when it fails — what it means
 * and what to do, plus a copy button so the error can be pasted somewhere.
 *
 * 022 Phase C W5: copy goes through t(); the copy button is a 44px target, shows
 * "Copied" for two seconds, and reports "Copy failed" instead of staying silent.
 */
import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Copy, HelpCircle, XCircle } from "lucide-react";
import { useI18n } from "@/lib/i18n";

/** How long "Copied" / "Copy failed" stays on the button before it resets. */
export const COPY_FEEDBACK_MS = 2000;

export type DiagnosticStatus = "ok" | "warn" | "fail" | "unknown";

export interface DiagnosticCheck {
  /** Plain-language name. Never a table or column name. */
  name: string;
  status: DiagnosticStatus;
  /** Human-readable value, e.g. "412 ms" or "3 queued". */
  value?: string;
  /** What "good" looks like, in the same unit as the value. */
  threshold?: string;
  /** Shown only when the status is fail/warn. */
  whatItMeans?: string;
  whatToDo?: string;
  /** The raw text a staff member may need to paste into a bug report. */
  errorText?: string;
}

const STATUS_META: Record<DiagnosticStatus, { labelKey: string; className: string; Icon: typeof CheckCircle2 }> = {
  ok: { labelKey: "staff.diag.status.ok", className: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30", Icon: CheckCircle2 },
  warn: { labelKey: "staff.diag.status.warn", className: "bg-amber-500/15 text-amber-300 border-amber-500/30", Icon: AlertTriangle },
  fail: { labelKey: "staff.diag.status.fail", className: "bg-red-500/15 text-red-300 border-red-500/30", Icon: XCircle },
  unknown: { labelKey: "staff.diag.status.unknown", className: "bg-muted text-muted-foreground border-border", Icon: HelpCircle },
};

function StatusChip({ status }: { status: DiagnosticStatus }) {
  const { t } = useI18n();
  const meta = STATUS_META[status];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${meta.className}`}>
      <meta.Icon aria-hidden="true" className="h-3 w-3" />
      {t(meta.labelKey)}
    </span>
  );
}

type CopyState = "idle" | "copied" | "failed";

function CopyErrorButton({ text }: { text: string }) {
  const { t } = useI18n();
  const [state, setState] = useState<CopyState>("idle");

  // Reset the feedback after a short pause. Clearing the timer on every change
  // means a stale reset can never wipe a newer result, and unmounting cancels it.
  useEffect(() => {
    if (state === "idle") return;
    const timer = setTimeout(() => setState("idle"), COPY_FEEDBACK_MS);
    return () => clearTimeout(timer);
  }, [state]);

  async function copy() {
    if (!navigator.clipboard?.writeText) {
      setState("failed");
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("failed");
    }
  }

  const label =
    state === "copied"
      ? t("staff.diag.copied")
      : state === "failed"
        ? t("staff.diag.copyFailed")
        : t("staff.diag.copyError");

  return (
    <button
      type="button"
      onClick={() => void copy()}
      className="inline-flex min-h-11 items-center gap-1 rounded-full border border-border px-3 text-[11px] font-semibold"
    >
      <Copy aria-hidden="true" className="h-3 w-3" />
      {label}
    </button>
  );
}

export function DiagnosticsCard({
  title,
  summary,
  checks,
  updatedAt,
}: {
  title: string;
  summary?: string;
  checks: DiagnosticCheck[];
  /** Already-formatted time of the last check. */
  updatedAt?: string;
}) {
  const { t } = useI18n();
  const worst: DiagnosticStatus = checks.some((c) => c.status === "fail")
    ? "fail"
    : checks.some((c) => c.status === "warn")
      ? "warn"
      : checks.length
        ? "ok"
        : "unknown";

  return (
    <section className="rounded-2xl border border-border bg-card p-4 text-card-foreground" aria-label={title}>
      <header className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold">{title}</h2>
          {summary ? <p className="mt-0.5 text-xs text-muted-foreground">{summary}</p> : null}
        </div>
        <StatusChip status={worst} />
      </header>

      <ul className="mt-3 space-y-3">
        {checks.map((check) => (
          <li key={check.name} className="rounded-xl border border-border/60 p-3">
            <div className="flex items-start justify-between gap-2">
              <p className="text-xs font-semibold">{check.name}</p>
              <StatusChip status={check.status} />
            </div>
            {check.value ? (
              <p className="mt-1 text-xs text-muted-foreground">
                {check.value}
                {check.threshold ? (
                  <span className="opacity-70"> · {t("staff.diag.goodIs", { threshold: check.threshold })}</span>
                ) : null}
              </p>
            ) : null}
            {check.status !== "ok" && (check.whatItMeans || check.whatToDo) ? (
              <dl className="mt-2 space-y-1 text-xs">
                {check.whatItMeans ? (
                  <div>
                    <dt className="font-semibold">{t("staff.diag.whatItMeans")}</dt>
                    <dd className="text-muted-foreground">{check.whatItMeans}</dd>
                  </div>
                ) : null}
                {check.whatToDo ? (
                  <div>
                    <dt className="font-semibold">{t("staff.diag.whatToDo")}</dt>
                    <dd className="text-muted-foreground">{check.whatToDo}</dd>
                  </div>
                ) : null}
              </dl>
            ) : null}
            {check.errorText ? (
              <div className="mt-2 flex justify-end">
                <CopyErrorButton text={check.errorText} />
              </div>
            ) : null}
          </li>
        ))}
      </ul>

      {updatedAt ? (
        <p className="mt-3 text-[11px] text-muted-foreground">{t("staff.diag.checked", { time: updatedAt })}</p>
      ) : null}
    </section>
  );
}
