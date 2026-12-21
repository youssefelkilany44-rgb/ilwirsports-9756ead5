import { createFileRoute, Link } from "@tanstack/react-router";
import { LegalReader, type LegalSection } from "@/components/legal/LegalReader";
import { COMPANY, CURRENT_PRIVACY_VERSION } from "@/lib/legal-versions";
import { shareUrl } from "@/lib/routes";
import { useI18n } from "@/lib/i18n";

export const Route = createFileRoute("/privacy")({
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
  component: PrivacyPage,
});

function PrivacyPage() {
  const { t } = useI18n();
  const sections: LegalSection[] = [
    {
      id: "collect",
      title: t("lg.pv.collect"),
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
      title: t("lg.pv.use"),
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
      title: t("lg.pv.sharing"),
      body: (
        <p>
          With other users (only what you make visible on your profile), with payment processors,
          with service providers under strict confidentiality, and where legally required.
        </p>
      ),
    },
    {
      id: "retention",
      title: t("lg.pv.retention"),
      body: (
        <p>
          We keep account data while your account is active. You can request deletion at any time
          from Settings or by emailing us. After deletion there is a 30-day grace recovery window.
        </p>
      ),
    },
    {
      id: "security",
      title: t("lg.pv.security"),
      body: (
        <p>
          We use industry-standard encryption in transit and at rest. No system is 100% secure —
          please use a strong, unique password and enable two-factor authentication when available.
        </p>
      ),
    },
    {
      id: "rights",
      title: t("lg.pv.rights"),
      body: (
        <p>
          Depending on your jurisdiction (including Malaysia PDPA and EU/UK GDPR), you may have
          rights to access, correct, export, or delete your data. Contact us to exercise them.
        </p>
      ),
    },
    {
      id: "pdpa",
      title: t("lg.pv.pdpa"),
      body: (
        <p>
          For users in Malaysia, personal data you submit through our forms (account, profile,
          session joins, store orders, refund and support requests) and the usage analytics we
          collect are processed in line with the Personal Data Protection Act 2010 (PDPA). You may
          request access to or correction of your personal data, or withdraw consent for optional
          processing, by contacting us.
        </p>
      ),
    },
    {
      id: "ai",
      title: t("lg.pv.ai"),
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
      title: t("lg.pv.cookies"),
      body: (
        <>
          <p>
            We use essential cookies for authentication and limited analytics to understand usage. You
            can control non-essential tracking from your device settings.
          </p>
          <p>
            On Malaysian public pages, the configured Adcash inline display banner may load
            without an interruption when you have not turned off optional advertising. Adcash
            can receive IP or device information and may use third-party cookies. This does not
            automatically permit Meta tracking, personalised advertising, pop-ups or new providers.
            Use <Link to="/cookies" hash="advertising-choices" className="underline underline-offset-4">
              Advertising choices
            </Link> to disable further optional ad requests on your device. For visitors outside
            Malaysia or when the region cannot be verified, optional advertising remains off
            until an explicit choice is made.
          </p>
          <p>
            Di Malaysia, iklan paparan Adcash yang dikonfigurasikan mungkin dimuat tanpa
            tetingkap gangguan jika anda belum mematikan iklan pilihan. Adcash mungkin
            menerima maklumat peranti atau alamat IP dan menggunakan kuki pihak ketiga.
            Anda boleh mematikan permintaan iklan seterusnya melalui pilihan pengiklanan
            di halaman Kuki. Pilihan ini tidak mengaktifkan penjejakan atau iklan
            diperibadikan secara automatik.
          </p>
          {/* OWNER REVIEW: Google's standard advertising-cookie disclosure (AdSense requirement). Confirm the wording against the current AdSense policy and your consent setup before launch. */}
          <p>
            Google and its partners use cookies to show ads based on your previous visits to this site
            and other sites. You can opt out of personalized advertising in{" "}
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
      title: t("lg.pv.children"),
      body: (
        <p>
          The Service is not directed to children under 13. We do not knowingly collect their data.
        </p>
      ),
    },
    {
      id: "intl",
      title: t("lg.pv.intl"),
      body: (
        <p>
          Data may be processed outside your country, including in Malaysia where{" "}
          {COMPANY.legalName} is registered. We use contractual safeguards where required by law.
        </p>
      ),
    },
    {
      id: "changes",
      title: t("lg.pv.changes"),
      body: <p>We will notify you of material changes via the app or email.</p>,
    },
    {
      id: "google",
      title: "Signing in with Google",
      body: (
        <p>
          If you choose to sign in with Google, Google shares your name, email address and profile
          photo with us. We use them only to create and identify your ILWIR Sports account, to show
          your name and photo inside the app, and to send you account emails. We do not sell them
          and we do not share them with advertisers. You can remove this access at any time from
          your Google account permissions, and you can delete your ILWIR Sports account by emailing{" "}
          <a href="mailto:privacy@mail.ilwirsports.app" className="text-emerald-glow underline">
            privacy@mail.ilwirsports.app
          </a>
          .
        </p>
      ),
    },
    {
      id: "contact",
      title: t("lg.pv.contact"),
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
      eyebrow={t("lg.eyebrowPrivacy")}
      title={t("lg.privacyTitle")}
      version={CURRENT_PRIVACY_VERSION}
      updated={t("lg.updatedMay")}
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
