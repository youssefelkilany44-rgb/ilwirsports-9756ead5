import { EntityTemplateLayout } from "@/components/store/EntityTemplateLayout";
import { loadEntityTemplate } from "@/lib/store/visual-template.loader";
import { createFileRoute, Link } from "@tanstack/react-router";
import { LegalReader, type LegalSection } from "@/components/legal/LegalReader";
import { COMPANY, CURRENT_PRIVACY_VERSION } from "@/lib/legal-versions";
import { shareUrl } from "@/lib/routes";

export const Route = createFileRoute("/privacy")({
  loader: () => loadEntityTemplate({ kind: "public_page", slug: "privacy" }),
  head: () => ({
    meta: [
      { title: "Privacy Policy — ILWIR SPORTS" },
      {
        name: "description",
        content: `How ${COMPANY.legalName} collects, uses, and protects your personal data on ILWIR SPORTS.`,
      },
      { property: "og:title", content: "Privacy Policy — ILWIR SPORTS" },
      { property: "og:url", content: shareUrl.privacy() },
    ],
    links: [{ rel: "canonical", href: shareUrl.privacy() }],
  }),
  component: PrivacyTemplatePage,
});

function PrivacyPage() {
  const sections: LegalSection[] = [
    {
      id: "collect",
      title: "Information We Collect",
      body: (
        <p>
          Account info (name, email), profile details you choose to share, sessions and clubs you
          join, payment metadata (we never store full card numbers), device and usage analytics, and
          approximate location when you use map features.
        </p>
      ),
    },
    {
      id: "use",
      title: "How We Use Information",
      body: (
        <p>
          To operate the Service, match you with relevant sessions and clubs, process payments,
          prevent fraud and abuse, and improve product quality. {COMPANY.legalName} never sells your
          personal data.
        </p>
      ),
    },
    {
      id: "sharing",
      title: "Sharing",
      body: (
        <p>
          With other users (only what you make visible on your profile), with payment processors,
          with service providers under strict confidentiality, and where legally required.
        </p>
      ),
    },
    {
      id: "retention",
      title: "Data Retention",
      body: (
        <p>
          We keep account data while your account is active. You can request deletion at any time
          from Settings or by emailing us. After deletion there is a 30-day grace recovery window.
        </p>
      ),
    },
    {
      id: "security",
      title: "Security",
      body: (
        <p>
          We use industry-standard encryption in transit and at rest. No system is 100% secure —
          please use a strong, unique password and enable two-factor authentication when available.
        </p>
      ),
    },
    {
      id: "rights",
      title: "Your Rights",
      body: (
        <p>
          Depending on your jurisdiction (including Malaysia PDPA and EU/UK GDPR), you may have
          rights to access, correct, export, or delete your data. Contact us to exercise them.
        </p>
      ),
    },
    {
      id: "ai",
      title: "AI Personalization & Moderation",
      body: (
        <p>
          We use AI to surface relevant sessions, generate recommendations, and assist with content
          moderation. AI decisions are reviewable; you can adjust AI personalization in Settings →
          Data & Security.
        </p>
      ),
    },
    {
      id: "cookies",
      title: "Cookies & Tracking",
      body: (
        <>
          <p>
            We use essential cookies for authentication and limited analytics to understand usage.
            You can control non-essential tracking from your device settings.
          </p>
          <p>
            On Malaysian public pages, the configured Adcash inline display banner may load without
            an interruption when you have not turned off optional advertising. Adcash can receive IP
            or device information and may use third-party cookies. This does not automatically
            permit Meta tracking, personalised advertising, pop-ups or new providers. Use{" "}
            <Link to="/cookies" hash="advertising-choices" className="underline underline-offset-4">
              Advertising choices
            </Link>{" "}
            to disable further optional ad requests on your device. For visitors outside Malaysia or
            when the region cannot be verified, optional advertising remains off until an explicit
            choice is made.
          </p>
          <p>
            Di Malaysia, iklan paparan Adcash yang dikonfigurasikan mungkin dimuat tanpa tetingkap
            gangguan jika anda belum mematikan iklan pilihan. Adcash mungkin menerima maklumat
            peranti atau alamat IP dan menggunakan kuki pihak ketiga. Anda boleh mematikan
            permintaan iklan seterusnya melalui pilihan pengiklanan di halaman Kuki. Pilihan ini
            tidak mengaktifkan penjejakan atau iklan diperibadikan secara automatik.
          </p>
          {/* OWNER REVIEW: Google's standard advertising-cookie disclosure (AdSense requirement). Confirm the wording against the current AdSense policy and your consent setup before launch. */}
          <p>
            Google and its partners use cookies to show ads based on your previous visits to this
            site and other sites. You can opt out of personalized advertising in{" "}
            <a
              href="https://adssettings.google.com"
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-4"
            >
              Google Ads Settings
            </a>
            . Third-party vendors can be opted out of personalized advertising at{" "}
            <a
              href="https://www.aboutads.info"
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-4"
            >
              aboutads.info
            </a>
            .
          </p>
        </>
      ),
    },
    {
      id: "children",
      title: "Children",
      body: (
        <p>
          The Service is not directed to children under 13. We do not knowingly collect their data.
        </p>
      ),
    },
    {
      id: "intl",
      title: "International Data Transfers",
      body: (
        <p>
          Data may be processed outside your country, including in Malaysia where{" "}
          {COMPANY.legalName} is registered. We use contractual safeguards where required by law.
        </p>
      ),
    },
    {
      id: "changes",
      title: "Changes",
      body: <p>We will notify you of material changes via the app or email.</p>,
    },
    {
      id: "contact",
      title: "Contact",
      body: (
        <p>
          Privacy questions? Email{" "}
          <a href={`mailto:${COMPANY.emails.privacy}`} className="text-emerald-glow underline">
            {COMPANY.emails.privacy}
          </a>
          .
        </p>
      ),
    },
  ];

  return (
    <LegalReader
      eyebrow="Legal · Privacy"
      title="Privacy Policy"
      version={CURRENT_PRIVACY_VERSION}
      updated="May 2026"
      docKey="privacy"
      intro={
        <p>
          {COMPANY.ownership} This policy explains what personal data we collect, why we collect it,
          and the choices you have.
        </p>
      }
      sections={sections}
    />
  );
}

function PrivacyTemplatePage() {
  const template = Route.useLoaderData();
  return (
    <EntityTemplateLayout entity={{ kind: "public_page", slug: "privacy" }} template={template}>
      <PrivacyPage />
    </EntityTemplateLayout>
  );
}
