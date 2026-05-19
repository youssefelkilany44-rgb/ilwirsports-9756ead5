/**
 * Cinematic unsubscribe page.
 *
 * Reads ?token=, GETs /email/unsubscribe to validate, then POSTs to confirm.
 * Matches the ILWIR AMOLED-luxury aesthetic (deep black + emerald glow).
 */
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Loader2, MailMinus, CheckCircle2, AlertTriangle } from "lucide-react";

export const Route = createFileRoute("/unsubscribe")({
  head: () => ({
    meta: [
      { title: "Unsubscribe — ILWIR" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: UnsubscribePage,
});

type Phase =
  | { state: "loading" }
  | { state: "ready" }
  | { state: "already" }
  | { state: "invalid" }
  | { state: "submitting" }
  | { state: "done" }
  | { state: "error"; message: string };

function UnsubscribePage() {
  const [phase, setPhase] = useState<Phase>({ state: "loading" });
  const token =
    typeof window !== "undefined"
      ? new URLSearchParams(window.location.search).get("token")
      : null;

  useEffect(() => {
    if (!token) {
      setPhase({ state: "invalid" });
      return;
    }
    (async () => {
      try {
        const res = await fetch(`/email/unsubscribe?token=${encodeURIComponent(token)}`);
        const json = await res.json();
        if (!res.ok) {
          setPhase({ state: "invalid" });
          return;
        }
        if (json.valid === false && json.reason === "already_unsubscribed") {
          setPhase({ state: "already" });
        } else if (json.valid) {
          setPhase({ state: "ready" });
        } else {
          setPhase({ state: "invalid" });
        }
      } catch (e: any) {
        setPhase({ state: "error", message: e?.message ?? "Network error" });
      }
    })();
  }, [token]);

  const confirm = async () => {
    if (!token) return;
    setPhase({ state: "submitting" });
    try {
      const res = await fetch("/email/unsubscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const json = await res.json();
      if (json.success || json.reason === "already_unsubscribed") {
        setPhase({ state: "done" });
      } else {
        setPhase({ state: "error", message: json.error ?? "Could not unsubscribe" });
      }
    } catch (e: any) {
      setPhase({ state: "error", message: e?.message ?? "Network error" });
    }
  };

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#020607] text-[#dbeee5]">
      {/* Ambient glow */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(60% 50% at 50% 0%, rgba(16,185,129,0.18), transparent 70%), radial-gradient(40% 35% at 50% 100%, rgba(201,168,76,0.10), transparent 70%)",
        }}
      />
      <div className="relative mx-auto flex min-h-screen max-w-[460px] flex-col items-center justify-center px-6 py-16">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, ease: "easeOut" }}
          className="w-full rounded-[24px] border border-emerald-500/20 bg-[#04110d]/90 p-8 shadow-[0_30px_80px_-30px_rgba(16,185,129,0.45)] backdrop-blur"
        >
          <div className="mb-6 flex items-center justify-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-full border border-emerald-500/30 bg-emerald-500/10">
              <Icon phase={phase} />
            </div>
          </div>
          <h1 className="text-center font-serif text-[26px] leading-tight tracking-tight text-white">
            {title(phase)}
          </h1>
          <p className="mt-3 text-center text-sm leading-relaxed text-[#94b3a8]">
            {body(phase)}
          </p>

          {phase.state === "ready" && (
            <button
              onClick={confirm}
              className="mt-7 w-full rounded-full bg-gradient-to-r from-emerald-500 to-emerald-600 px-6 py-3 text-sm font-semibold tracking-wide text-black transition hover:brightness-110"
            >
              Confirm unsubscribe
            </button>
          )}
          {phase.state === "submitting" && (
            <button
              disabled
              className="mt-7 inline-flex w-full items-center justify-center gap-2 rounded-full bg-emerald-500/40 px-6 py-3 text-sm font-semibold text-black/70"
            >
              <Loader2 className="h-4 w-4 animate-spin" />
              Processing…
            </button>
          )}

          <p className="mt-8 text-center text-[10px] uppercase tracking-[0.32em] text-[#5b7a70]">
            ILWIR — premium sports communication
          </p>
        </motion.div>
      </div>
    </main>
  );
}

function Icon({ phase }: { phase: Phase }) {
  if (phase.state === "loading" || phase.state === "submitting")
    return <Loader2 className="h-6 w-6 animate-spin text-emerald-300" />;
  if (phase.state === "done" || phase.state === "already")
    return <CheckCircle2 className="h-6 w-6 text-emerald-300" />;
  if (phase.state === "invalid" || phase.state === "error")
    return <AlertTriangle className="h-6 w-6 text-amber-300" />;
  return <MailMinus className="h-6 w-6 text-emerald-300" />;
}

function title(phase: Phase): string {
  switch (phase.state) {
    case "loading":
      return "Checking your link";
    case "ready":
      return "Unsubscribe from ILWIR emails?";
    case "submitting":
      return "Updating your preferences";
    case "done":
      return "You're unsubscribed";
    case "already":
      return "Already unsubscribed";
    case "invalid":
      return "Link not recognised";
    case "error":
      return "Something went wrong";
  }
}

function body(phase: Phase): string {
  switch (phase.state) {
    case "loading":
      return "One moment while we verify your unsubscribe token.";
    case "ready":
      return "You will stop receiving session and operational emails from ILWIR. Critical security messages may still arrive.";
    case "submitting":
      return "Hold tight — saving your choice.";
    case "done":
      return "Your email has been removed from ILWIR sends. You can re-enable any time from your account settings.";
    case "already":
      return "This email is already off our list. No further action needed.";
    case "invalid":
      return "This unsubscribe link is missing or has expired. Open the link directly from the most recent ILWIR email.";
    case "error":
      return phase.message;
  }
}
