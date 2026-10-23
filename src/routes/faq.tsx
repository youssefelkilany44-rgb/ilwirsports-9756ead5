import { createFileRoute, Link } from "@tanstack/react-router";
import { COMPANY } from "@/lib/legal-versions";
import { brandedUrl } from "@/lib/routes";
import { jsonLdScript } from "@/lib/seo-jsonld";

export const Route = createFileRoute("/faq")({
  head: () => ({
    meta: [
      { title: "Frequently Asked Questions — ILWIR SPORTS" },
      {
        name: "description",
        content:
          "Answers about ILWIR SPORTS ownership, cookies, session fees, refunds, and user content, drawn from published policies.",
      },
      { name: "robots", content: "index,follow" },
      { property: "og:title", content: "Frequently Asked Questions — ILWIR SPORTS" },
      { property: "og:url", content: brandedUrl("/faq") },
    ],
    links: [{ rel: "canonical", href: brandedUrl("/faq") }],
    // FAQPage is built from the same FAQS the page renders, so the structured
    // data and the visible answers cannot drift apart.
    scripts: [
      jsonLdScript({
        "@context": "https://schema.org",
        "@type": "FAQPage",
        "@id": `${brandedUrl("/faq")}#faq`,
        mainEntity: FAQS.map(({ question, answer }) => ({
          "@type": "Question",
          name: question,
          acceptedAnswer: { "@type": "Answer", text: answer },
        })),
      }),
    ],
  }),
  component: PublicFaqPage,
});

const FAQS = [
  {
    question: "Who operates ILWIR SPORTS?",
    answer: COMPANY.ownership,
  },
  {
    question: "How does ILWIR SPORTS use cookies and tracking?",
    answer:
      "We use essential cookies for authentication and limited analytics to understand usage. You can control non-essential tracking from your device settings.",
  },
  {
    question: "Who sets session fees?",
    answer: "Hosts set their own session fees.",
  },
  {
    question: "Which refund policy applies to a session?",
    answer:
      "Refunds are governed by the host’s stated policy and applicable consumer law in Malaysia and your jurisdiction.",
  },
  {
    question: "Who owns and is responsible for content I post?",
    answer: `You retain ownership of content you post but grant ${COMPANY.legalName} a worldwide, non-exclusive license to display it within the Service. You are responsible for the content you upload.`,
  },
  {
    question: "Where can I ask a support question?",
    answer: `Contact support at ${COMPANY.emails.support}.`,
  },
] as const;

function PublicFaqPage() {
  return (
    <main className="min-h-dvh bg-background text-pearl">
      <section className="mx-auto max-w-4xl px-5 py-12 sm:px-8 sm:py-16">
        <p className="text-xs font-bold uppercase tracking-[0.28em] text-emerald-glow">
          ILWIR SPORTS · Help
        </p>
        <h1 className="mt-3 font-display text-4xl font-bold leading-tight sm:text-5xl">
          Frequently Asked Questions
        </h1>
        <p className="mt-4 max-w-2xl text-sm leading-7 text-mist">
          Answers below restate information from our published policies.
        </p>

        <div className="mt-10 divide-y divide-border/60 border-y border-border/60">
          {FAQS.map(({ question, answer }) => (
            <section key={question} className="py-6">
              <h2 className="font-display text-lg font-bold text-pearl">{question}</h2>
              <p className="mt-2 text-sm leading-7 text-mist">{answer}</p>
            </section>
          ))}
        </div>

        <nav aria-label="Related policies" className="mt-8 flex flex-wrap gap-5 text-sm">
          <Link className="text-emerald-glow underline underline-offset-4" to="/privacy">
            Privacy Policy
          </Link>
          <Link className="text-emerald-glow underline underline-offset-4" to="/terms">
            Terms of Service
          </Link>
          <a
            className="text-emerald-glow underline underline-offset-4"
            href={`mailto:${COMPANY.emails.support}`}
          >
            Contact Support
          </a>
        </nav>
      </section>
    </main>
  );
}
