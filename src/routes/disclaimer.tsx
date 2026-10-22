import { createFileRoute } from "@tanstack/react-router";
import { LegalReader, type LegalSection } from "@/components/legal/LegalReader";
import { COMPANY, CURRENT_TERMS_VERSION } from "@/lib/legal-versions";
import { brandedUrl } from "@/lib/routes";

export const Route = createFileRoute("/disclaimer")({
  head: () => ({
    meta: [
      { title: "Disclaimer — ILWIR SPORTS" },
      {
        name: "description",
        content: `Service disclaimers and session refund terms from ILWIR SPORTS Terms of Service. ${COMPANY.ownership}`,
      },
      { name: "robots", content: "index,follow" },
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
      id: "service",
      title: "Service Disclaimer",
      body: (
        <p>
          The Service is provided “as is”. To the fullest extent permitted by law, {COMPANY.legalName}
          is not liable for indirect or consequential damages arising from your use of the Service.
        </p>
      ),
    },
    {
      id: "sessions-payments-refunds",
      title: "Sessions, Payments & Refunds",
      body: (
        <p>
          Hosts set their own session fees. ILWIR facilitates payment processing. Refunds are
          governed by the host's stated policy and applicable consumer law in Malaysia and your
          jurisdiction.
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
      intro={
        <p>
          {COMPANY.ownership} This page restates the applicable disclaimers and session terms in our
          Terms of Service.
        </p>
      }
      sections={sections}
    />
  );
}
