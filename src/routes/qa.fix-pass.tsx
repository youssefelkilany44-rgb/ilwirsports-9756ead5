/**
 * /qa/fix-pass — internal UI QA checklist for the 7-fix audit pass.
 * Links to every fixed route and lists the expected text/components so a
 * human can manually verify in <30 seconds. Noindexed.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { BackButton } from "@/components/navigation/BackButton";
import { CheckCircle2, ExternalLink } from "lucide-react";

export const Route = createFileRoute("/qa/fix-pass")({
  head: () => ({
    meta: [
      { title: "QA · Fix Pass Checklist — ILWIR" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: FixPassQA,
});

type Item = {
  id: string;
  title: string;
  to: string;
  external?: boolean;
  expect: string[];
};

const ITEMS: Item[] = [
  {
    id: "fix-1",
    title: "FIX 1 — Tier badge on public profile",
    to: "/u/your-handle-here",
    expect: [
      "Open any /u/<handle> for a Pro or Elite user.",
      "EliteIdentityCard ring should match the user's tier (Pro = cyan/fuchsia, Elite = emerald/gold).",
      "Tier label under the avatar must NOT say FREE for a paying user.",
      "Self view resolves membership through the canonical membership hook; other profiles use the public display projection.",
    ],
  },
  {
    id: "fix-2",
    title: 'FIX 2 — "clubs" wording in membership perks',
    to: "/membership",
    expect: [
      'Pro card perks list shows "Run up to 3 clubs" and "Featured clubs in Discover".',
      'Elite card shows "Unlimited clubs".',
      'Footer reads "Your history, sessions and clubs stay yours."',
      'FAQ reads "Your history, sessions, clubs and achievements are always kept."',
      'No occurrences of "communities" in any perk line.',
    ],
  },
  {
    id: "fix-3",
    title: 'FIX 3 — "Club competitions" header on Compete',
    to: "/compete",
    expect: ['Third section header reads "Club competitions" (not "Community competitions").'],
  },
  {
    id: "fix-4",
    title: "FIX 4 — Clubs tab feature flag",
    to: "/clubs",
    expect: [
      "Page should show actual club cards / browse UI.",
      'Must NOT render the LockedExperience "Brotherhood Clubs Are Preparing" screen.',
      "Same applies to /tournaments.",
    ],
  },
  {
    id: "fix-5a",
    title: "FIX 5a — BackButton on /compete",
    to: "/compete",
    expect: ["Sticky top bar with ← back arrow; fallback → /"],
  },
  {
    id: "fix-5b",
    title: "FIX 5b — BackButton on /membership",
    to: "/membership",
    expect: ["Sticky top bar with ← back arrow; fallback → /profile"],
  },
  {
    id: "fix-5c",
    title: "FIX 5c — BackButton on /orders",
    to: "/orders",
    expect: ["Sticky top bar with ← back arrow; fallback → /profile"],
  },
  {
    id: "fix-5d",
    title: "FIX 5d — BackButton on /me/organizing",
    to: "/me/organizing",
    expect: ["Sticky top bar with ← back arrow; fallback → /profile"],
  },
  {
    id: "fix-5e",
    title: "FIX 5e — BackButton on /me/organizing/payouts",
    to: "/me/organizing/payouts",
    expect: ["Sticky top bar with ← back arrow; fallback → /me/organizing"],
  },
  {
    id: "fix-5f",
    title: "FIX 5f — BackButton on /leagues/:id",
    to: "/compete",
    expect: [
      "Open any league row from /compete.",
      "League detail page has sticky top bar with ← back arrow; fallback → /compete",
    ],
  },
  {
    id: "fix-5g",
    title: "FIX 5g — BackButton on /flexmatch/:leagueId/:matchId",
    to: "/compete",
    expect: [
      "Drill into a league → match.",
      "Match page has sticky top bar with ← back arrow; fallback → /leagues/:leagueId",
      'Old inline "Back to league" link is removed.',
    ],
  },
  {
    id: "fix-6",
    title: "FIX 6 — Admin league creation: sport + entry fee",
    to: "/admin/leagues",
    expect: [
      'Click "New league" — sheet opens.',
      "Sport field is a <select> with 8 options (tennis, padel, pickleball, badminton, futsal, football, basketball, volleyball).",
      '"Entry fee (RM)" numeric input is present below City/Region.',
      "Submit wires entry_fee_cents = RM × 100 to createFlexLeague.",
    ],
  },
  {
    id: "fix-7",
    title: "FIX 7 — Blog sticky back header + CTA",
    to: "/blog",
    expect: [
      "Open any blog article (e.g. /blog/best-futsal-courts-kuala-lumpur).",
      'Sticky "← Blog" header pinned to top.',
      'Bottom of article shows the gold-bordered "Find a game tonight." CTA → /sessions.',
      'Old "← All articles" link at the very bottom is gone.',
    ],
  },
];

function FixPassQA() {
  return (
    <main className="mx-auto max-w-3xl pb-12">
      <div className="sticky top-0 z-30 flex items-center gap-2 border-b border-border/40 bg-background/85 px-4 py-3 backdrop-blur-md">
        <BackButton fallbackTo="/" />
        <h1 className="font-display text-sm font-bold text-pearl">QA · Fix Pass</h1>
      </div>

      <div className="px-4 pt-6">
        <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow">
          Internal QA
        </p>
        <h2 className="mt-1 font-display text-2xl font-bold text-pearl">7-fix audit checklist</h2>
        <p className="mt-2 text-sm text-mist">
          Tap each row to open the affected route in a new tab and verify the expected text or
          component. Noindexed; not part of public nav.
        </p>

        <ul className="mt-6 space-y-3">
          {ITEMS.map((item) => (
            <li key={item.id} className="rounded-2xl border border-border/60 bg-card/40 p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="size-4 text-emerald-glow shrink-0" />
                    <h3 className="font-display text-sm font-bold text-pearl">{item.title}</h3>
                  </div>
                  <Link
                    to={item.to as string}
                    search={(current: never) => current}
                    params={(current: never) => current}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 inline-flex items-center gap-1 text-[11px] font-mono text-gold hover:underline"
                  >
                    {item.to}
                    <ExternalLink className="size-3" />
                  </Link>
                </div>
              </div>
              <ul className="mt-3 space-y-1.5 pl-6 text-[13px] leading-relaxed text-mist list-disc">
                {item.expect.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </li>
          ))}
        </ul>

        <p className="mt-8 text-[11px] text-muted-foreground">
          Done? Migration <code className="text-pearl">feature_flags</code> (clubs + tournaments) is
          already applied via the audit pass. Tier badge reads from{" "}
          <code className="text-pearl">display_tier</code>.
        </p>
      </div>
    </main>
  );
}
