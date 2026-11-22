import { createFileRoute, Link } from "@tanstack/react-router";
import { LegalReader, type LegalSection } from "@/components/legal/LegalReader";
import { COMPANY, CURRENT_PRIVACY_VERSION } from "@/lib/legal-versions";
import { brandedUrl } from "@/lib/routes";
import { AdvertisingChoices } from "@/components/ads/AdvertisingChoices";

/**
 * T101 — `/cookies`.
 *
 * Deliberately narrow: this page restates the "Cookies & Tracking" section of
 * the Privacy Policy rather than introducing a second, independent cookie
 * policy. Two documents that describe the same practice will eventually
 * disagree, and the one a regulator reads is whichever is less favourable.
 *
 * Anything this page says that the Privacy Policy does not already say is
 * marked [OWNER REVIEW], because a legal claim invented by an engineer is a
 * liability, not a feature.
 */
export const Route = createFileRoute("/cookies")({
  head: () => ({
    meta: [
      { title: "Cookies — ILWIR SPORTS" },
      {
        name: "description",
        content: `How ${COMPANY.legalName} uses cookies and local storage on ILWIR SPORTS.`,
      },
      { property: "og:title", content: "Cookies — ILWIR SPORTS" },
      { property: "og:url", content: brandedUrl("/cookies") },
    ],
    links: [{ rel: "canonical", href: brandedUrl("/cookies") }],
  }),
  component: CookiesPage,
});

function CookiesPage() {
  const sections: LegalSection[] = [
    {
      id: "summary",
      title: "The short version",
      body: (
        <p>
          We use essential cookies to keep you signed in, and limited analytics to understand how the
          Service is used. You can control non-essential tracking from your device settings. This is
          the same position stated in the{" "}
          <Link to="/privacy" hash="cookies" className="text-emerald-glow underline">
            Privacy Policy
          </Link>
          , and that document governs if the two ever differ.
        </p>
      ),
    },
    {
      id: "essential",
      title: "Essential",
      body: (
        <>
          <p>
            These are required for the Service to work and cannot be turned off without breaking
            sign-in. They hold your session and the preferences needed to render the app correctly.
          </p>
          <p>The exact cookie names and lifetimes are not listed on this page.</p>
          {/* OWNER REVIEW: if the owner wants the cookie names and lifetimes listed,
              they must be read from the running deployment, not written from memory. */}
        </>
      ),
    },
    {
      id: "analytics",
      title: "Analytics",
      body: (
        <p>
          Limited analytics help us understand usage — which pages are reached, which journeys fail.
          You can control non-essential tracking from your device settings.
        </p>
      ),
    },
    {
      id: "not-used",
      title: "What we do not do",
      body: (
        <>
          <p>
            We do not store full card numbers. Payment details are handled by the payment provider.
            See “Information We Collect” in the{" "}
            <Link to="/privacy" hash="collect" className="text-emerald-glow underline">
              Privacy Policy
            </Link>
            .
          </p>
          {/* OWNER REVIEW: whether any third-party advertising or cross-site tracking
              cookie is set is the owner's decision and must match what /ads-config
              actually injects in the live build. This page does not assert either way. */}
        </>
      ),
    },
    {
      id: "control",
      title: "Controlling cookies",
      body: (
        <p>
          Non-essential tracking can be limited from your device or browser settings. Blocking
          essential cookies will prevent sign-in. Your rights over the data we hold are set out under
          “Your Rights” in the Privacy Policy.
        </p>
      ),
    },
    {
      id: "advertising-choices",
      title: "Advertising choices",
      body: <AdvertisingChoices />,
    },
    {
      id: "contact",
      title: "Contact",
      body: (
        <p>
          Questions about cookies? Email{" "}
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
      eyebrow="Legal · Cookies"
      title="Cookies"
      version={CURRENT_PRIVACY_VERSION}
      updated="May 2026"
      docKey="cookies"
      intro={<p>How {COMPANY.legalName} uses cookies and local storage. This page restates the Privacy Policy; it does not replace it.</p>}
      sections={sections}
    />
  );
}
