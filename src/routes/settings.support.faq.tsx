import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { ArrowLeft, ChevronDown, HelpCircle, Mail } from "lucide-react";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";

const FAQ: Array<{ q: string; a: string }> = [
  {
    q: "What is ILWIR?",
    a: "ILWIR is a luxury operating system for Muslim athletes — sessions, clubs, deen, and community held together by Barakah.",
  },
  {
    q: "How do I host a session?",
    a: "Open Sessions, tap the host button, choose your sport, time, venue and capacity. Invitations and chat are created automatically.",
  },
  {
    q: "How do invites and joining work?",
    a: "You can share a session link, QR code, or invite friends directly. Hosts can approve requests when the session requires it.",
  },
  {
    q: "What is Barakah mode?",
    a: "Barakah mode calms the interface, honors prayer windows, and surfaces Islamic ambience like dhikr, Jumu'ah cues, and a Ramadan glow.",
  },
  {
    q: "How do I change notifications?",
    a: "Settings → Notifications. You can test a real push, set quiet hours, and tune per-category alerts.",
  },
  {
    q: "How do I export my data?",
    a: "Settings → Data → Export my data. You'll download a full JSON archive of your profile, sessions, notifications, blocks, and reports.",
  },
  {
    q: "How do I delete my account?",
    a: "Settings → Data → Delete account. Deletion happens after a 30-day grace period — you can cancel any time during that window.",
  },
  {
    q: "I found a bug or have feedback. How do I reach you?",
    a: "Email support@ilwirsports.app and we'll respond within two business days.",
  },
];

export const Route = createFileRoute("/settings/support/faq")({
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw redirect({ to: "/login" });
  },
  head: () => ({
    meta: [{ title: "Help & FAQ · ILWIR" }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: FAQ.map((item) => ({
            "@type": "Question",
            name: item.q,
            acceptedAnswer: { "@type": "Answer", text: item.a },
          })),
        }),
      },
    ],
  }),
  component: FaqPage,
});


function FaqPage() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <div className="relative min-h-dvh bg-background pb-24">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[36vh]"
        style={{ background: "radial-gradient(60% 60% at 50% 0%, oklch(0.42 0.12 160 / 0.28), transparent 70%)" }}
      />
      <header className="relative z-10 flex items-center gap-3 px-5 pt-5">
        <Link
          to="/settings/support"
          aria-label="Back"
          className="grid h-9 w-9 place-items-center rounded-full border border-border bg-card/60 text-mist hover:text-pearl"
        >
          <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
        </Link>
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-glow">Help</p>
          <h1 className="font-display text-2xl font-bold text-pearl">FAQ</h1>
        </div>
      </header>

      <main className="relative z-10 px-5">
        <section className="mt-5 overflow-hidden rounded-3xl border border-border bg-card/60 backdrop-blur-xl">
          <ul className="divide-y divide-border/60">
            {FAQ.map((item, i) => {
              const expanded = open === i;
              return (
                <li key={item.q}>
                  <button
                    type="button"
                    onClick={() => setOpen(expanded ? null : i)}
                    className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left"
                    aria-expanded={expanded}
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <HelpCircle className="h-4 w-4 shrink-0 text-emerald-glow" />
                      <span className="text-sm text-pearl">{item.q}</span>
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-mist transition-transform ${expanded ? "rotate-180" : ""}`}
                    />
                  </button>
                  {expanded && (
                    <p className="px-5 pb-5 text-[13px] leading-relaxed text-mist">{item.a}</p>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        <a
          href="mailto:support@mail.ilwirsports.app?subject=ILWIR%20Support"
          className="mt-5 flex w-full items-center justify-center gap-2 rounded-full border border-emerald-glow/30 bg-emerald-glow/5 px-6 py-3.5 font-display text-sm font-bold uppercase tracking-[0.2em] text-emerald-glow transition hover:bg-emerald-glow/10"
        >
          <Mail className="h-4 w-4" />
          Contact support
        </a>

        <p className="mt-4 text-center text-[10px] uppercase tracking-[0.3em] text-mist">
          No Ego. Just ILWIR.
        </p>
      </main>
    </div>
  );
}
