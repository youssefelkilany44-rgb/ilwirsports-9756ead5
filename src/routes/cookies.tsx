import { createFileRoute } from "@tanstack/react-router";
import { LegalReader, type LegalSection } from "@/components/legal/LegalReader";
import { COMPANY, CURRENT_PRIVACY_VERSION } from "@/lib/legal-versions";
import { brandedUrl } from "@/lib/routes";

export const Route = createFileRoute("/cookies")({
  head: () => ({
    meta: [
      { title: "Cookie Policy — ILWIR SPORTS" },
      {
        name: "description",
        content: `Cookie and tracking information from the ILWIR SPORTS Privacy Policy. ${COMPANY.ownership}`,
      },
      { name: "robots", content: "index,follow" },
      { property: "og:title", content: "Cookie Policy — ILWIR SPORTS" },
      { property: "og:url", content: brandedUrl("/cookies") },
    ],
    links: [{ rel: "canonical", href: brandedUrl("/cookies") }],
  }),
  component: CookiesPage,
});

function CookiesPage() {
  const sections: LegalSection[] = [
    {
      id: "cookies-and-tracking",
      title: "Cookies & Tracking",
      body: (
        <p>
          We use essential cookies for authentication and limited analytics to understand usage. You
          can control non-essential tracking from your device settings.
        </p>
      ),
    },
  ];

  return (
    <LegalReader
      eyebrow="Legal · Cookies"
      title="Cookie Policy"
      version={CURRENT_PRIVACY_VERSION}
      updated="May 2026"
      docKey="cookies"
      intro={
        <p>
          {COMPANY.ownership} This page restates the Cookies & Tracking information in our Privacy
          Policy.
        </p>
      }
      sections={sections}
    />
  );
}
