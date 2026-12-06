import { createFileRoute, Link } from "@tanstack/react-router";
import { requireAuthClient } from "@/lib/require-auth-client";
import { ArrowLeft, ChevronDown, HelpCircle, Mail } from "lucide-react";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { BackButton } from "@/components/navigation/BackButton";
import { translate, useI18n } from "@/lib/i18n";

// FAQ copy lives in the settings-support i18n domain (ssu.faq.*). The static
// JSON-LD below renders the English originals via translate("en", ...).
const FAQ: Array<{ qKey: string; aKey: string }> = [
  { qKey: "ssu.faq.q1", aKey: "ssu.faq.a1" },
  { qKey: "ssu.faq.q2", aKey: "ssu.faq.a2" },
  { qKey: "ssu.faq.q3", aKey: "ssu.faq.a3" },
  { qKey: "ssu.faq.q4", aKey: "ssu.faq.a4" },
  { qKey: "ssu.faq.q5", aKey: "ssu.faq.a5" },
  { qKey: "ssu.faq.q6", aKey: "ssu.faq.a6" },
  { qKey: "ssu.faq.q7", aKey: "ssu.faq.a7" },
  { qKey: "ssu.faq.q8", aKey: "ssu.faq.a8" },
];

export const Route = createFileRoute("/settings/support/faq")({
  beforeLoad: () => requireAuthClient(),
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
            name: translate("en", item.qKey),
            acceptedAnswer: { "@type": "Answer", text: translate("en", item.aKey) },
          })),
        }),
      },
    ],
  }),
  component: FaqPage,
});

function FaqPage() {
  const { t } = useI18n();
  const [open, setOpen] = useState<number | null>(0);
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
        <BackButton fallbackTo="/chats" />
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-glow">
            {t("ssu.helpEyebrow")}
          </p>
          <h1 className="font-display text-2xl font-bold text-pearl">{t("ssu.faq.title")}</h1>
        </div>
      </header>

      <main className="relative z-10 px-5">
        <section className="mt-5 overflow-hidden rounded-3xl border border-border bg-card/60 backdrop-blur-xl">
          <ul className="divide-y divide-border/60">
            {FAQ.map((item, i) => {
              const expanded = open === i;
              return (
                <li key={item.qKey}>
                  <button
                    type="button"
                    onClick={() => setOpen(expanded ? null : i)}
                    className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left"
                    aria-expanded={expanded}
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <HelpCircle className="h-4 w-4 shrink-0 text-emerald-glow" />
                      <span className="text-sm text-pearl">{t(item.qKey)}</span>
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-mist transition-transform ${expanded ? "rotate-180" : ""}`}
                    />
                  </button>
                  {expanded && (
                    <p className="px-5 pb-5 text-[13px] leading-relaxed text-mist">{t(item.aKey)}</p>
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
          {t("ssu.contactSupport")}
        </a>

        <p className="mt-4 text-center text-[10px] uppercase tracking-[0.3em] text-mist">
          {t("ssu.signoff")}
        </p>
      </main>
    </div>
  );
}
