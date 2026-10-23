import { createFileRoute, Link } from "@tanstack/react-router";
import { LegalReader, type LegalSection } from "@/components/legal/LegalReader";
import { COMPANY, CURRENT_TERMS_VERSION } from "@/lib/legal-versions";
import { brandedUrl } from "@/lib/routes";

/**
 * T101 — `/disclaimer`.
 *
 * Restates the "Disclaimers & Liability" section of the Terms of Service. It
 * does not add a second liability regime: "as is", and no liability for
 * indirect or consequential damages to the fullest extent permitted by law, are
 * the Terms' own words and are reproduced as such.
 *
 * The one thing this page adds is scope — sport carries a physical risk that a
 * generic "as is" clause does not make obvious to a reader, so it is stated
 * plainly and marked [OWNER REVIEW] because it is new language, not restated
 * language.
 */
export const Route = createFileRoute("/disclaimer")({
  head: () => ({
    meta: [
      { title: "Disclaimer — ILWIR SPORTS" },
      {
        name: "description",
        content: `Disclaimers for ${COMPANY.legalName}: the Service is provided as is, and participation in sport carries risk.`,
      },
      { property: "og:title", content: "Disclaimer — ILWIR SPORTS" },
      { property: "og:url", content: brandedUrl("/disclaimer") },
    ],
    links: [{ rel: "canonical", href: brandedUrl("/disclaimer") }],
  }),
  component: DisclaimerPage,
});

function DisclaimerPage() {
  const sections: LegalSection[] = [
    {
      id: "as-is",
      title: "The Service is provided as is",
      body: (
        <p>
          The Service is provided “as is”. To the fullest extent permitted by law,{" "}
          {COMPANY.legalName} is not liable for indirect or consequential damages arising from your
          use of the Service. These are the words of the{" "}
          <Link to="/terms" hash="liability" className="text-emerald-glow underline">
            Terms of Service
          </Link>
          , which govern.
        </p>
      ),
    },
    {
      id: "physical-risk",
      title: "Playing sport carries physical risk",
      body: (
        <>
          <p>
            ILWIR organises and lists sessions; it does not supervise play, inspect venues, or
            provide medical cover. You play at your own risk and are responsible for your own
            fitness to take part.
          </p>
          {/* OWNER REVIEW: this paragraph is new language, not restated Terms language,
              and must be reviewed by the owner before it is relied upon. */}
        </>
      ),
    },
    {
      id: "hosts",
      title: "Sessions run by hosts and clubs",
      body: (
        <>
          <p>
            Many sessions are created by independent hosts and clubs, not by ILWIR. Their sessions
            are listed on the Service; the host is responsible for running them. The review that
            community competitions pass through before appearing is described in the{" "}
            <Link to="/editorial-policy" className="text-emerald-glow underline">
              Editorial Policy
            </Link>
            .
          </p>
          {/* OWNER REVIEW: the precise allocation of responsibility between ILWIR and a
              host is a contractual question that this page does not settle. */}
        </>
      ),
    },
    {
      id: "content-accuracy",
      title: "Information on the Service",
      body: (
        <>
          <p>
            Session details — time, venue, price, capacity — are supplied by hosts and can change.
            The price shown at checkout is the price charged; if a price changes between your order
            summary and payment, the order is refused rather than charged differently.
          </p>
          {/* OWNER REVIEW: no warranty of accuracy for third-party content is asserted
              here. If the owner wants one disclaimed explicitly, the wording must be theirs. */}
        </>
      ),
    },
    {
      id: "editorial",
      title: "Articles and guides",
      body: (
        <p>
          Editorial content is produced as described in the{" "}
          <Link to="/editorial-policy" className="text-emerald-glow underline">
            Editorial Policy
          </Link>
          . It is general information about sport and community, not medical, legal or financial
          advice.
        </p>
      ),
    },
    {
      id: "contact",
      title: "Contact",
      body: (
        <p>
          Questions? Email{" "}
          <a href={`mailto:${COMPANY.emails.support}`} className="text-emerald-glow underline">
            {COMPANY.emails.support}
          </a>
          .
        </p>
      ),
    },
  ];

  return (
    <LegalReader
      eyebrow="Legal · Disclaimer"
      title="Disclaimer"
      version={CURRENT_TERMS_VERSION}
      updated="May 2026"
      docKey="disclaimer"
      intro={<p>Disclaimers for {COMPANY.legalName}. This page restates the Terms of Service; it does not replace them.</p>}
      sections={sections}
    />
  );
}
