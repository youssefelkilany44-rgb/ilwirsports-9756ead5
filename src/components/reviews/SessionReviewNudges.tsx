import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { MessageCircle, Star } from "lucide-react";
import { APP_ORIGIN } from "@/lib/routes";
import { openExternal } from "@/lib/external-open";
import { copyTextWithFallback } from "@/lib/clipboard";
import { toast } from "sonner";
import { requestSessionReviewNudges } from "@/lib/session-reviews.nudges.functions";

function sessionPath(sessionId: string) {
  return `/sessions/${encodeURIComponent(sessionId)}`;
}

function whatsappShareUrl(sessionId: string, title: string) {
  const sessionUrl = new URL(sessionPath(sessionId), APP_ORIGIN).toString();
  const message = `Thanks for joining ${title}. If you have a moment, please share an honest review of the session: ${sessionUrl}`;
  return `whatsapp://send?text=${encodeURIComponent(message)}`;
}

/** Opens the WhatsApp share sheet; if the device refuses, the session link is copied instead. */
function shareOnWhatsApp(sessionId: string, title: string) {
  const result = openExternal(whatsappShareUrl(sessionId, title), { context: "review_nudge_share" });
  if (result.ok) return;
  void copyTextWithFallback(new URL(sessionPath(sessionId), APP_ORIGIN).toString()).then((copied) =>
    copied ? toast.success("WhatsApp did not open. The session link was copied.") : toast.error("Could not share. Copy the session link from your browser."),
  );
}

export function HostReviewNudges({
  sessionId,
  sessionTitle,
}: {
  sessionId: string;
  sessionTitle: string;
}) {
  const requestNudges = useServerFn(requestSessionReviewNudges);
  const [busy, setBusy] = useState(false);
  const [capReached, setCapReached] = useState(false);
  const [status, setStatus] = useState("");

  async function sendReminder() {
    setBusy(true);
    setStatus("");
    try {
      const result = await requestNudges({ data: { session_id: sessionId } });
      if (result.capReached) {
        setCapReached(true);
        setStatus("The push reminder has already been sent. The in-app prompt remains available.");
      } else if (!result.ok && result.notified === 0) {
        setStatus("We couldn't send the reminder. Please try again.");
      } else if (!result.ok) {
        setStatus("Some reminders couldn't be sent. Please try again later.");
      } else if (result.notified > 0) {
        setStatus("Review reminder sent to eligible attendees.");
      } else {
        setStatus("No reminder was sent. Eligible attendees may already have reviewed or have session reminders disabled.");
      }
    } catch {
      setStatus("We couldn't send the reminder. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-labelledby="collect-reviews-title"
      className="relative isolate overflow-hidden rounded-2xl border border-emerald-300/20 bg-gradient-to-br from-card via-card to-emerald-950/40 p-5 shadow-lg shadow-emerald-950/20"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 -left-1/3 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-white/5 to-transparent motion-safe:animate-[ilwir-premium-shimmer_2.6s_ease-in-out_infinite] motion-reduce:hidden"
      />
      <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-emerald-300/20 bg-emerald-300/10 text-emerald-200">
            <Star aria-hidden="true" className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.24em] text-emerald-200/80">
              After the session
            </p>
            <h2 id="collect-reviews-title" className="mt-1 text-lg font-bold text-pearl">
              Collect reviews
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-mist">
              Thank your players and invite honest feedback. Each eligible attendee gets one push; the session page also has an in-app prompt.
            </p>
          </div>
        </div>
        <div className="flex shrink-0 flex-col gap-2 sm:w-52">
          <button
            type="button"
            onClick={() => shareOnWhatsApp(sessionId, sessionTitle)}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-emerald-300/30 bg-emerald-300/10 px-4 py-2.5 text-sm font-semibold text-emerald-100 transition-colors hover:bg-emerald-300/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-200"
          >
            <MessageCircle aria-hidden="true" className="h-4 w-4" />
            Share on WhatsApp
          </button>
          <button
            type="button"
            onClick={sendReminder}
            disabled={busy || capReached}
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-emerald-300 px-4 py-2.5 text-sm font-bold text-emerald-950 transition-colors hover:bg-emerald-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-100 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy ? "Sending…" : capReached ? "Push reminder already sent" : "Send review reminder"}
          </button>
        </div>
      </div>
      <p className="relative mt-3 min-h-5 text-xs text-mist" role="status" aria-live="polite">
        {status}
      </p>
    </section>
  );
}

export function SessionReviewPrompt({
  sessionId,
  reviewHref = `${sessionPath(sessionId)}#leave-review`,
}: {
  sessionId: string;
  reviewHref?: string;
}) {
  return (
    <aside className="rounded-2xl border border-gold/20 bg-card/70 p-4">
      <div className="flex items-start gap-3">
        <Star aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-gold" />
        <div>
          <h2 className="text-sm font-semibold text-pearl">How was your session?</h2>
          <p className="mt-1 text-sm leading-relaxed text-mist">
            Your honest feedback helps players choose well and hosts keep improving. Any rating is welcome.
          </p>
          <a
            href={reviewHref}
            className="mt-3 inline-flex min-h-10 items-center rounded-lg px-2 text-sm font-semibold text-emerald-200 underline decoration-emerald-200/40 underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-200"
          >
            Leave an honest review
          </a>
        </div>
      </div>
    </aside>
  );
}
