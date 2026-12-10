import { createFileRoute, Link } from "@tanstack/react-router";
import { Mail, ShieldCheck } from "lucide-react";
import { useI18n } from "@/lib/i18n";

const SUPPORT_EMAIL = "support@ilwirsports.app";

// See the route-tree note in about.tsx.
export const Route = createFileRoute("/contact")({
  head: () => ({
    meta: [
      { title: "Contact ILWIR SPORTS — Support and Safety" },
      {
        name: "description",
        content:
          "Contact ILWIR SPORTS for account support, safety reports, partnerships and store help.",
      },
      { property: "og:title", content: "Contact ILWIR SPORTS" },
      { property: "og:url", content: "https://ilwirsports.app/contact" },
    ],
    links: [{ rel: "canonical", href: "https://ilwirsports.app/contact" }],
  }),
  component: ContactPage,
});

function ContactPage() {
  const { t } = useI18n();
  return (
    <main className="min-h-dvh bg-background text-pearl">
      <section className="mx-auto max-w-3xl px-5 pb-16 pt-16 sm:px-8">
        <p className="text-xs font-bold uppercase tracking-[0.28em] text-emerald-glow">
          {t("contact.eyebrow")}
        </p>
        <h1 className="mt-4 font-display text-4xl font-bold sm:text-5xl">{t("contact.h1")}</h1>
        <p className="mt-5 max-w-2xl text-base leading-7 text-mist">{t("contact.intro")}</p>

        <div className="mt-10 border-y border-border/60 py-8">
          <div className="flex items-start gap-4">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-emerald-glow/35 bg-emerald-glow/10 text-emerald-glow">
              <Mail className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-xl font-bold">{t("contact.email.h")}</h2>
              <a
                className="mt-2 block break-all text-sm font-semibold text-emerald-glow underline"
                href={`mailto:${SUPPORT_EMAIL}`}
              >
                {SUPPORT_EMAIL}
              </a>
              <p className="mt-2 text-sm leading-6 text-mist">{t("contact.email.note")}</p>
            </div>
          </div>
        </div>

        <section className="mt-8 text-sm leading-6 text-mist" aria-labelledby="contact-company">
          <h2 id="contact-company" className="font-display text-xl font-bold text-pearl">
            {t("contact.company.h")}
          </h2>
          <p className="mt-4">{t("contact.company.operator")}</p>
          <dl className="mt-4">
            <dt className="font-semibold text-pearl">{t("contact.company.addressLabel")}</dt>
            <dd className="mt-1">{t("contact.company.address")}</dd>
          </dl>
          <p className="mt-4">{t("contact.company.response")}</p>
        </section>

        <div className="mt-8 flex items-start gap-3 text-sm leading-6 text-mist">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-gold" aria-hidden="true" />
          <p>
            {t("contact.emergency.pre")}{" "}
            <Link to="/guidelines" className="text-gold underline">
              {t("contact.emergency.link")}
            </Link>
            .
          </p>
        </div>
      </section>
    </main>
  );
}
