/**
 * Maps JSON-LD / internal-link validation failures to concrete fix
 * suggestions surfaced on /admin/seo-scan. Keep advice short, actionable,
 * and tied to ILWIR's actual code paths (seo-public-meta.ts builders,
 * InternalLinkGraph component).
 */

type FixContext = {
  kind?: string; // "city" | "club" | "tournament" | "session" | "athlete" | "static"
  path?: string;
};

const GENERIC: Record<string, (missing: string[], ctx: FixContext) => string> = {
  Document: () =>
    `Add at least one <script type="application/ld+json"> block in the route's head() — use buildCitySeoHead / buildClubSeoHead / buildTournamentSeoHead from src/lib/seo-public-meta.ts.`,
  HTTP: (m) =>
    `Page returned ${m.join(", ")}. Check the loader doesn't throw for SSR (no requireSupabaseAuth on public routes) and that the slug still resolves.`,
  FETCH: () =>
    `Crawler couldn't reach the URL. Confirm the route is deployed and the published domain is responding.`,
  InternalLinks: (_, ctx) =>
    `Render <InternalLinkGraph> on this page (see src/components/seo/InternalLinkGraph.tsx). Pass clubs/athletes/sessions/tournaments arrays + hubs from buildGraphHubs()${
      ctx.kind === "session"
        ? " — already wired in PublicSessionPreview; verify the page actually renders it."
        : "."
    }`,
  JSON: () =>
    `JSON-LD payload is not valid JSON. Re-serialize with JSON.stringify(...) and avoid template-string interpolation of unescaped values.`,
};

const BY_TYPE: Record<string, (missing: string[], ctx: FixContext) => string> = {
  SportsClub: (m) =>
    `SportsClub is missing: ${m.join(", ")}. In buildClubSeoHead, ensure name + url are always set and address|location resolves from club.city or club.region.`,
  SportsOrganization: (m) =>
    `SportsOrganization is missing: ${m.join(", ")}. Same fix as SportsClub — name, url and an address|location are required.`,
  SportsEvent: (m) =>
    `SportsEvent is missing: ${m.join(", ")}. In buildTournamentSeoHead, set startDate (ISO), location.name (city or venue), and eventStatus="https://schema.org/EventScheduled".`,
  Event: (m) =>
    `Event is missing: ${m.join(", ")}. On session detail pages, include startDate, location.name and eventStatus in the inline JSON-LD.`,
  Person: (m) =>
    `Person is missing: ${m.join(", ")}. On /u/$handle, set name (display_name || username) and url (shareUrl.user(handle)).`,
  BreadcrumbList: (m) =>
    `BreadcrumbList itemListElement issue: ${m.join(", ")}. Each entry needs position (1..n), name, and item (absolute URL).`,
  FAQPage: (m) =>
    `FAQPage is missing: ${m.join(", ")}. Each Question needs name + acceptedAnswer.text — buildCitySeoHead expects {q, a} pairs.`,
};

export function suggestFix(err: { type: string; missing: string[] }, ctx: FixContext = {}): string {
  const typed = BY_TYPE[err.type];
  if (typed) return typed(err.missing, ctx);
  const generic = GENERIC[err.type];
  if (generic) return generic(err.missing, ctx);
  return `Address missing field(s): ${err.missing.join(", ")} on ${err.type}.`;
}
