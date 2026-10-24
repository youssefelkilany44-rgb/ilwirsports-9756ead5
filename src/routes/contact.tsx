import { createFileRoute, Link } from "@tanstack/react-router";
import { Mail, ShieldCheck } from "lucide-react";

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
  return (
    <main className="min-h-dvh bg-background text-pearl">
      <section className="mx-auto max-w-3xl px-5 pb-16 pt-16 sm:px-8">
        <p className="text-xs font-bold uppercase tracking-[0.28em] text-emerald-glow">Support</p>
        <h1 className="mt-4 font-display text-4xl font-bold sm:text-5xl">Talk to ILWIR SPORTS.</h1>
        <p className="mt-5 max-w-2xl text-base leading-7 text-mist">
          Use the channel below for account access, store orders, session safety, partnerships or a
          problem that needs a human review. Include the relevant session or order ID, but never
          send a password, OTP or full payment-card details.
        </p>

        {/* OWNER REVIEW: no reply-time promise is published. Add the typical reply time here only once the owner confirms it, and confirm the support mailbox is monitored. */}
        <div className="mt-10 border-y border-border/60 py-8">
          <div className="flex items-start gap-4">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-emerald-glow/35 bg-emerald-glow/10 text-emerald-glow">
              <Mail className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-xl font-bold">Email support</h2>
              <a
                className="mt-2 block break-all text-sm font-semibold text-emerald-glow underline"
                href={`mailto:${SUPPORT_EMAIL}`}
              >
                {SUPPORT_EMAIL}
              </a>
              <p className="mt-2 text-sm leading-6 text-mist">
                Replies are handled by the ILWIR SPORTS team.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-8 flex items-start gap-3 text-sm leading-6 text-mist">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-gold" aria-hidden="true" />
          <p>
            For immediate danger, contact local emergency services first. For community conduct,
            read the{" "}
            <Link to="/guidelines" className="text-gold underline">
              ILWIR SPORTS guidelines
            </Link>
            .
          </p>
        </div>
      </section>
    </main>
  );
}
