import { createFileRoute } from "@tanstack/react-router";
import { LegalReader, type LegalSection } from "@/components/legal/LegalReader";
import { COMPANY, CURRENT_TERMS_VERSION } from "@/lib/legal-versions";
import { brandedUrl } from "@/lib/routes";

export const Route = createFileRoute("/editorial-policy")({
  head: () => ({
    meta: [
      { title: "Editorial Policy — ILWIR SPORTS" },
      {
        name: "description",
        content: `User content responsibilities stated in ILWIR SPORTS Terms of Service. ${COMPANY.ownership}`,
      },
      { name: "robots", content: "index,follow" },
      { property: "og:title", content: "Editorial Policy — ILWIR SPORTS" },
      { property: "og:url", content: brandedUrl("/editorial-policy") },
    ],
    links: [{ rel: "canonical", href: brandedUrl("/editorial-policy") }],
  }),
  component: EditorialPolicyPage,
});

function EditorialPolicyPage() {
  const sections: LegalSection[] = [
    {
      id: "user-content",
      title: "User Content",
      body: (
        <p>
          You retain ownership of content you post but grant {COMPANY.legalName} a worldwide,
          non-exclusive license to display it within the Service. You are responsible for the
          content you upload.
        </p>
      ),
    },
    {
      id: "additional-standards",
      title: "Additional Editorial Standards",
      body: <p>[OWNER REVIEW]</p>,
    },
  ];

  return (
    <LegalReader
      eyebrow="Legal · Editorial"
      title="Editorial Policy"
      version={CURRENT_TERMS_VERSION}
      updated="May 2026"
      docKey="editorial-policy"
      intro={
        <p>
          {COMPANY.ownership} This page restates the user-content terms already published in our
          Terms of Service.
        </p>
      }
      sections={sections}
    />
  );
}
