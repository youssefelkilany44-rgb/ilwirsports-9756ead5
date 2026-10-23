import { createFileRoute } from "@tanstack/react-router";
import { LegalReader, type LegalSection } from "@/components/legal/LegalReader";
import { COMPANY, CURRENT_TERMS_VERSION } from "@/lib/legal-versions";

/**
 * T101 — `/editorial-policy`.
 *
 * This is the one page of the three with no existing text to restate, so it is
 * written from what the repository actually does rather than from what an
 * editorial policy usually claims:
 *
 *  - articles are produced by the article engine (`.claude/skills/ilwir-article-engine/`);
 *  - a quality gate blocks anything scoring below 60 or carrying slop flags;
 *  - template product articles carry `metadata.auto = true` and stay noindex
 *    until they are enriched (T104);
 *  - the owner can pause generation by setting `cadence: paused`.
 *
 * Every claim about independence, correction duties or liability is marked
 * [OWNER REVIEW], because those are commitments only the owner can make.
 */
export const Route = createFileRoute("/editorial-policy")({
  head: () => ({
    meta: [
      { title: "Editorial Policy — ILWIR SPORTS" },
      {
        name: "description",
        content: `How ${COMPANY.legalName} produces, reviews and publishes articles on ILWIR SPORTS.`,
      },
      { property: "og:title", content: "Editorial Policy — ILWIR SPORTS" },
      { property: "og:url", content: "https://ilwirsports.app/editorial-policy" },
    ],
    links: [{ rel: "canonical", href: "https://ilwirsports.app/editorial-policy" }],
  }),
  component: EditorialPolicyPage,
});

function EditorialPolicyPage() {
  const sections: LegalSection[] = [
    {
      id: "who",
      title: "Who publishes here",
      body: (
        <p>
          {COMPANY.ownership} Editorial content is published under the ILWIR SPORTS name by{" "}
          {COMPANY.legalName}. Individual authors are identified on their author page where one
          exists.
        </p>
      ),
    },
    {
      id: "how",
      title: "How articles are produced",
      body: (
        <>
          <p>
            Articles are drafted with an assisted writing pipeline and then pass a quality gate
            before they can publish. The gate refuses a draft that scores below the minimum or that
            carries slop markers — padding, unsupported claims, or filler that says nothing about the
            sport or the place.
          </p>
          <p>
            The owner can pause publishing entirely; when generation is paused, nothing new is
            produced.
          </p>
        </>
      ),
    },
    {
      id: "template",
      title: "Template pages stay out of search until they are real",
      body: (
        <p>
          Some product and city pages are generated from a template. Those carry an automatic flag
          and are marked <code>noindex</code> until they are enriched with real detail, so a thin
          page cannot compete in search or be mistaken for editorial work. Pages with no live content
          are kept out of the index for the same reason.
        </p>
      ),
    },
    {
      id: "community",
      title: "Community competitions are reviewed",
      body: (
        <p>
          ILWIR runs the official leagues and tournaments. Beyond those, only verified organisers and
          club owners can create their own, and every community competition is reviewed by ILWIR
          before it appears.
        </p>
      ),
    },
    {
      id: "accuracy",
      title: "Accuracy and corrections",
      body: (
        <>
          <p>
            We aim to describe sessions, venues and results as they are. Prices and schedules shown
            in the product come from the live data, not from article copy.
          </p>
          <p>
            <strong>[OWNER REVIEW]</strong> — a correction SLA, a right-of-reply window, and a
            published retraction practice are commitments this page does not make. If the owner wants
            them stated, the wording and the turnaround must be theirs.
          </p>
        </>
      ),
    },
    {
      id: "independence",
      title: "Independence and commercial content",
      body: (
        <>
          <p>
            Sponsored placements, where they exist, are labelled as such. Sponsors of ILWIR are
            listed publicly in the site footer.
          </p>
          <p>
            <strong>[OWNER REVIEW]</strong> — whether editorial coverage may ever be influenced by a
            commercial relationship, and how that firewall is enforced, is a policy decision for the
            owner. This page does not assert a firewall that has not been agreed.
          </p>
        </>
      ),
    },
    {
      id: "ai",
      title: "Assisted writing, stated plainly",
      body: (
        <p>
          Drafts are machine-assisted. That is disclosed here rather than left for a reader to
          discover. The quality gate and the owner's ability to pause publishing are the controls on
          it, and both are described above.
        </p>
      ),
    },
    {
      id: "contact",
      title: "Contact",
      body: (
        <p>
          Editorial questions or a factual correction? Email{" "}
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
      eyebrow="Legal · Editorial"
      title="Editorial Policy"
      version={CURRENT_TERMS_VERSION}
      updated="May 2026"
      docKey="editorial-policy"
      intro={<p>How ${COMPANY.legalName} produces and publishes editorial content on ILWIR SPORTS.</p>}
      sections={sections}
    />
  );
}
