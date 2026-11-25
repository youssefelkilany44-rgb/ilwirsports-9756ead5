import { EntityTemplateLayout } from "@/components/store/EntityTemplateLayout";
import { loadEntityTemplate } from "@/lib/store/visual-template.loader";
import { createFileRoute } from "@tanstack/react-router";
import { LegalReader, type LegalSection } from "@/components/legal/LegalReader";
import { COMPANY, CURRENT_GUIDELINES_VERSION } from "@/lib/legal-versions";
import { shareUrl } from "@/lib/routes";

export const Route = createFileRoute("/guidelines")({
  loader: () => loadEntityTemplate({ kind: "public_page", slug: "guidelines" }),
  head: () => ({
    meta: [
      { title: "Community Guidelines — ILWIR SPORTS" },
      {
        name: "description",
        content: `The shared code of conduct for the ILWIR SPORTS community. ${COMPANY.tagline}`,
      },
      { property: "og:title", content: "Community Guidelines — ILWIR SPORTS" },
      { property: "og:url", content: shareUrl.guidelines() },
    ],
    links: [{ rel: "canonical", href: shareUrl.guidelines() }],
  }),
  component: GuidelinesTemplatePage,
});

function GuidelinesPage() {
  const sections: LegalSection[] = [
    {
      id: "spirit",
      title: "The ILWIR Spirit",
      body: (
        <p>
          ILWIR exists to bring Muslim athletes together with brotherhood, discipline, and
          excellence. Every session, message, and post should reflect the tagline we live by:{" "}
          <em>{COMPANY.tagline}</em>
        </p>
      ),
    },
    {
      id: "respect",
      title: "Respect & Adab",
      body: (
        <p>
          Treat every player with respect regardless of skill, age, or background. No insults,
          mocking, profanity, or aggression — on-court or in chats.
        </p>
      ),
    },
    {
      id: "honesty",
      title: "Honesty in Play",
      body: (
        <p>
          Show up when you book. Pay your share. No cheating, no fake accounts, no impersonation.
          Reputation scores reflect real behavior.
        </p>
      ),
    },
    {
      id: "safety",
      title: "Safety First",
      body: (
        <p>
          Report unsafe venues, harassment, or rule violations through the in-app report tools.
          Emergencies should be reported to local authorities first.
        </p>
      ),
    },
    {
      id: "content",
      title: "Content Standards",
      body: (
        <p>
          No hate speech, sexual content, gambling promotion, weapons, or material that violates
          Islamic values or local law. Photos must respect the privacy and dignity of others.
        </p>
      ),
    },
    {
      id: "commerce",
      title: "Commerce & Sponsorship",
      body: (
        <p>
          Selling, sponsorships, and promotions on ILWIR must go through the official Store or
          Sponsor channels. Unsolicited commercial messages are not allowed in club chats.
        </p>
      ),
    },
    {
      id: "moderation",
      title: "Moderation & Appeals",
      body: (
        <p>
          We combine AI-assisted moderation with human review. If your account is restricted you can
          appeal through Settings → Privacy & Safety → Appeal centre.
        </p>
      ),
    },
    {
      id: "consequences",
      title: "Consequences",
      body: (
        <p>
          Violations may result in warnings, feature limits, suspensions, or permanent bans. Severe
          violations are reported to authorities where required by law.
        </p>
      ),
    },
    {
      id: "contact",
      title: "Contact",
      body: (
        <p>
          Need to flag something serious? Email{" "}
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
      eyebrow="Community"
      title="Community Guidelines"
      version={CURRENT_GUIDELINES_VERSION}
      updated="May 2026"
      docKey="guidelines"
      intro={
        <p>
          These guidelines are the shared standard for everyone on ILWIR SPORTS. They apply across
          every session, club, chat, store interaction, and tournament — globally.
        </p>
      }
      sections={sections}
    />
  );
}

function GuidelinesTemplatePage() {
  const template = Route.useLoaderData();
  return (
    <EntityTemplateLayout entity={{ kind: "public_page", slug: "guidelines" }} template={template}>
      <GuidelinesPage />
    </EntityTemplateLayout>
  );
}
