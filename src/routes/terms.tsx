import { EntityTemplateLayout } from "@/components/store/EntityTemplateLayout";
import { loadEntityTemplate } from "@/lib/store/visual-template.loader";
import { createFileRoute } from "@tanstack/react-router";
import { LegalReader, type LegalSection } from "@/components/legal/LegalReader";
import { COMPANY, CURRENT_TERMS_VERSION } from "@/lib/legal-versions";
import { shareUrl } from "@/lib/routes";

export const Route = createFileRoute("/terms")({
  loader: () => loadEntityTemplate({ kind: "public_page", slug: "terms" }),
  head: () => ({
    meta: [
      { title: "Terms of Service — ILWIR SPORTS" },
      {
        name: "description",
        content: `ILWIR SPORTS Terms of Service. ${COMPANY.ownership}`,
      },
      { property: "og:title", content: "Terms of Service — ILWIR SPORTS" },
      { property: "og:url", content: shareUrl.terms() },
    ],
    links: [{ rel: "canonical", href: shareUrl.terms() }],
  }),
  component: TermsTemplatePage,
});

function TermsPage() {
  const sections: LegalSection[] = [
    {
      id: "acceptance",
      title: "Acceptance of Terms",
      body: (
        <p>
          By creating an account or using ILWIR SPORTS ("the Service"), you agree to these Terms of
          Service entered into with {COMPANY.attribution}. If you do not agree, do not use the
          Service.
        </p>
      ),
    },
    {
      id: "eligibility",
      title: "Eligibility",
      body: (
        <p>
          You must be at least 13 years old. By using the Service, you represent that you meet this
          requirement and that the information you provide is accurate.
        </p>
      ),
    },
    {
      id: "account",
      title: "Account Responsibilities",
      body: (
        <p>
          You are responsible for safeguarding your account credentials and for all activity under
          your account. Notify us immediately of any unauthorized use.
        </p>
      ),
    },
    {
      id: "conduct",
      title: "Conduct",
      body: (
        <p>
          You agree to act with respect, integrity, and brotherhood — the values at the heart of
          ILWIR. Harassment, hate speech, cheating, or any unlawful behavior will result in account
          suspension.
        </p>
      ),
    },
    {
      id: "payments",
      title: "Sessions, Payments & Refunds",
      body: (
        <p>
          Hosts set their own session fees. ILWIR facilitates payment processing. Refunds are
          governed by the host's stated policy and applicable consumer law in Malaysia and your
          jurisdiction.
        </p>
      ),
    },
    {
      id: "content",
      title: "Content",
      body: (
        <p>
          You retain ownership of content you post but grant {COMPANY.legalName} a worldwide,
          non-exclusive license to display it within the Service. You are responsible for the
          content you upload.
        </p>
      ),
    },
    {
      id: "premium",
      title: "Premium Membership & Subscriptions",
      body: (
        <p>
          Premium memberships renew automatically until cancelled. You may cancel at any time from
          Settings; cancellation takes effect at the end of the current billing period. Statutory
          rights are not affected.
        </p>
      ),
    },
    {
      id: "termination",
      title: "Termination",
      body: (
        <p>
          We may suspend or terminate accounts that violate these Terms. You may delete your account
          at any time from Settings.
        </p>
      ),
    },
    {
      id: "liability",
      title: "Disclaimers & Liability",
      body: (
        <p>
          The Service is provided "as is". To the fullest extent permitted by law,{" "}
          {COMPANY.legalName} is not liable for indirect or consequential damages arising from your
          use of the Service.
        </p>
      ),
    },
    {
      id: "law",
      title: "Governing Law",
      body: (
        <p>
          These Terms are governed by the laws of Malaysia, without regard to conflict-of-law
          principles. Disputes shall be resolved in the courts of Malaysia, unless mandatory
          consumer protections in your jurisdiction provide otherwise.
        </p>
      ),
    },
    {
      id: "changes",
      title: "Changes",
      body: (
        <p>
          We may update these Terms. Material changes will be communicated in-app or by email, and
          continued use indicates acceptance.
        </p>
      ),
    },
    {
      id: "contact",
      title: "Contact",
      body: (
        <p>
          Questions? Reach us at{" "}
          <a
            href={`mailto:${COMPANY.emails.support}?subject=${encodeURIComponent("ILWIR Support")}`}
            className="text-emerald-glow underline"
          >
            {COMPANY.emails.support}
          </a>
          .
        </p>
      ),
    },
  ];

  return (
    <LegalReader
      eyebrow="Legal · Terms"
      title="Terms of Service"
      version={CURRENT_TERMS_VERSION}
      updated="May 2026"
      docKey="terms"
      intro={
        <p>
          {COMPANY.ownership} These Terms govern your access to the ILWIR SPORTS platform, web app,
          mobile experience and all related services.
        </p>
      }
      sections={sections}
    />
  );
}

function TermsTemplatePage() {
  const template = Route.useLoaderData();
  return (
    <EntityTemplateLayout entity={{ kind: "public_page", slug: "terms" }} template={template}>
      <TermsPage />
    </EntityTemplateLayout>
  );
}
