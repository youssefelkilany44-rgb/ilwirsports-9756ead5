import { createFileRoute } from "@tanstack/react-router";
import { LegalReader, type LegalSection } from "@/components/legal/LegalReader";
import { COMPANY, CURRENT_PRIVACY_VERSION } from "@/lib/legal-versions";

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
      { property: "og:url", content: "https://ilwirsports.app/cookies" },
    ],
    links: [{ rel: "canonical", href: "https://ilwirsports.app/cookies" }],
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
          <a href="/privacy#cookies" className="text-emerald-glow underline">
            Privacy Policy
          </a>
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
          <p>
            <strong>[OWNER REVIEW]</strong> — the exact cookie names and lifetimes are not published
            here. If the owner wants them listed, they must be read from the running deployment
            rather than written from memory.
          </p>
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
            <a href="/privacy#collect" className="text-emerald-glow underline">
              Privacy Policy
            </a>
            .
          </p>
          <p>
            <strong>[OWNER REVIEW]</strong> — whether any third-party advertising or cross-site
            tracking cookie is set is a decision for the owner and must match what
            `/ads-config` actually injects in the live build. This page does not assert either way.
          </p>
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
      intro={<p>How ${COMPANY.legalName} uses cookies and local storage. This page restates the Privacy Policy; it does not replace it.</p>}
      sections={sections}
    />
  );
}
