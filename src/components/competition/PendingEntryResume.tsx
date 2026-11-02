import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";

/** The sweep window the expiry cron enforces (migration 20261003106000). */
export const PENDING_PAYMENT_WINDOW_MS = 60 * 60 * 1000;

export type PendingEntry = {
  status: string;
  created_at: string;
} | null;

/**
 * Spec 015 T074 — resume-payment card for registrations stuck in
 * pending_payment. Fresh entries (< 60 min) get a resume button with the
 * remaining window; stale-but-unswept entries may still pay (cron lag) and
 * say so; swept/withdrawn entries explain the state instead of failing
 * silently on submit.
 */
export function PendingEntryResume({
  registration,
  amountLabel,
  onResume,
  busy,
  disabled = false,
  dashboardHref,
  dashboardLabel,
}: {
  registration: PendingEntry;
  amountLabel: string;
  onResume: () => void;
  busy: boolean;
  disabled?: boolean;
  dashboardHref: string;
  dashboardLabel: string;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!registration || registration.status !== "pending_payment") return;
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, [registration]);

  if (!registration) return null;

  if (registration.status === "confirmed") {
    return (
      <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-sm text-emerald-100">
        You're in! This entry is already confirmed.
        <Link to={dashboardHref} className="ml-2 underline underline-offset-4">
          {dashboardLabel}
        </Link>
      </div>
    );
  }

  if (registration.status !== "pending_payment") {
    return (
      <div className="rounded-2xl border border-border bg-card/60 p-4 text-sm text-muted-foreground">
        Your previous entry ({registration.status}) is no longer payable. Contact the organizer if
        you need back in — re-registering won't work while the old entry stands.
      </div>
    );
  }

  const expiresAt = new Date(registration.created_at).getTime() + PENDING_PAYMENT_WINDOW_MS;
  const remainingMs = expiresAt - now;
  const stale = remainingMs <= 0;
  const remainingMin = Math.max(1, Math.ceil(remainingMs / 60_000));

  return (
    <div
      className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4"
      data-testid="pending-entry-resume"
    >
      <p className="text-sm font-semibold text-amber-100">You have an unpaid entry ({amountLabel})</p>
      <p className="mt-1 text-xs text-amber-200/80">
        {stale
          ? "Your 60-minute payment window has passed — the entry may already be released. You can still try once."
          : `Your payment window closes in ~${remainingMin} min. Unpaid entries are released automatically.`}
      </p>
      <button
        type="button"
        onClick={onResume}
        disabled={busy || disabled}
        className="mt-3 inline-flex min-h-[44px] items-center rounded-xl bg-emerald-500/90 px-4 text-sm font-medium text-black disabled:opacity-50"
      >
        {busy ? "Starting payment…" : "Resume payment"}
      </button>
    </div>
  );
}
