import type { SessionArticleFacts, SessionArticleFaq } from "@/lib/session-article/facts";

export type SessionArticleTemplate = {
  title: string;
  slug: string | null;
  excerpt: string;
  body_md: string;
  faq: SessionArticleFaq[];
};

function inline(value: string): string {
  return value.replace(/[\\`*_{}\[\]()#+.!|>]/g, "\\$&").replace(/\r?\n/g, " ");
}

function formatLabel(facts: SessionArticleFacts): string | null {
  const parts = [facts.session.sport, facts.session.format].filter(Boolean);
  const label = parts.join(" ");
  const guide = facts.session.formationGuide;
  return [label || null, guide].filter(Boolean).join(" — ") || null;
}

function answerFaq(facts: SessionArticleFacts): SessionArticleFaq[] {
  const items: SessionArticleFaq[] = [];
  const format = formatLabel(facts);
  if (format) items.push({ question: "What format is this session?", answer: format });

  const when = facts.session.startAtDisplay;
  const where = [facts.venue.name, facts.venue.city].filter(Boolean).join(", ");
  if (when && where) items.push({ question: "When and where is it?", answer: `${when} MYT at ${where}.` });
  else if (when) items.push({ question: "When does it start?", answer: `${when} MYT.` });
  else if (where) items.push({ question: "Where is it?", answer: where });

  if (facts.session.feeLabel) {
    items.push({ question: "What is the session fee?", answer: facts.session.feeLabel });
  }
  if (facts.counts.booked !== null && facts.counts.spotsLeft !== null) {
    items.push({
      question: "How many places remain?",
      answer: `${facts.counts.booked} booked; ${facts.counts.spotsLeft} spots left.`,
    });
  }
  return items;
}

function markdownLink(label: string, url: string): string {
  return `[${inline(label)}](${url.replace(/[()\\]/g, "")})`;
}

function isLineupSport(facts: SessionArticleFacts): boolean {
  return /^(football|futsal)$/i.test(facts.session.sport ?? "");
}

function markFactSections(body: string): string {
  return body.replace(
    /(^|\n\n)(## [^\n]+)\n\n([\s\S]*?)(?=\n\n## [^\n]+|$)/g,
    (_match, gap: string, heading: string, facts: string) =>
      `${gap}${heading}\n\n<!-- session-facts:start -->\n${facts.trim()}\n<!-- session-facts:end -->`,
  );
}

/** Renders a deterministic, facts-only article until an approved AI pass replaces prose. */
export function renderSessionArticleTemplate(facts: SessionArticleFacts): SessionArticleTemplate {
  const sportFormat = formatLabel(facts);
  const place = [facts.venue.name, facts.venue.city].filter(Boolean).join(", ");
  const titleLocation = [facts.venue.name, facts.venue.city].filter(Boolean).join(", ");
  const titleSuffix = sportFormat && facts.venue.name
    ? sportFormat + " at " + titleLocation
    : [sportFormat, titleLocation].filter(Boolean).join(" at ");
  const title = titleSuffix ? `${facts.session.title} — ${titleSuffix}` : facts.session.title;
  const when = facts.session.startAtDisplay;
  const faq = answerFaq(facts);
  const sections: string[] = [];

  sections.push([
    "## What, when and where",
    facts.session.title ? inline(facts.session.title) : "Session details are listed on ILWIR.",
    sportFormat ? `Format: ${inline(sportFormat)}.` : null,
    when ? `Starts ${inline(when)} MYT.` : null,
    place ? `Venue: ${inline(place)}.` : null,
    facts.venue.address ? `Address: ${inline(facts.venue.address)}.` : null,
    facts.venue.mapUrl ? markdownLink("Open venue map", facts.venue.mapUrl) : null,
    facts.session.minSkill ? `Level: ${inline(facts.session.minSkill)}.` : null,
    facts.session.gender ? `Session group: ${inline(facts.session.gender)}.` : null,
    facts.venue.prayerInfo ? `Verified prayer information: ${inline(facts.venue.prayerInfo)}.` : null,
  ].filter(Boolean).join("\n\n"));

  sections.push([
    "## Who is coming",
    facts.counts.booked !== null
      ? `${facts.counts.booked} booked${facts.counts.spotsLeft === null ? "" : ` · ${facts.counts.spotsLeft} spots left`}.`
      : "See the session page for current availability.",
  ].join("\n\n"));

  const hostLines = [
    facts.host.displayName ? `Host: ${inline(facts.host.displayName)}.` : "Hosted by the session organizer.",
    facts.host.sessionsHosted === null ? null : `${facts.host.sessionsHosted} sessions hosted on ILWIR.`,
  ].filter(Boolean);
  sections.push(["## The host", ...hostLines].join("\n\n"));

  const historyLines = [
    facts.venueHistory.pastSessionCount === null
      ? "Venue history is not available."
      : `${facts.venueHistory.pastSessionCount} past ILWIR sessions recorded at this venue.`,
    facts.venueHistory.sports.length ? `Sports recorded: ${facts.venueHistory.sports.map(inline).join(", ")}.` : null,
    ...facts.venueHistory.upcomingSessions.map((item) =>
      markdownLink(`${item.title}${item.sport ? ` · ${item.sport}` : ""}`, `/session/${encodeURIComponent(item.slug)}`),
    ),
  ].filter(Boolean);
  sections.push(["## The venue on ILWIR", ...historyLines].join("\n\n"));

  if (isLineupSport(facts)) {
    const formation = facts.formation;
    const playLines = [
      sportFormat
        ? `The session is listed as ${inline(sportFormat)}.`
        : "The session format is not recorded yet.",
      formation
        ? `${formation.source === "saved" ? "The lineup uses" : "The default shape is"} GK + ${inline(formation.name)}, ${formation.playersPerSide} players a side.`
        : null,
      formation ? `Positions: ${formation.positions.map(inline).join(", ")}.` : null,
      formation && formation.teamCount !== null ? `This lineup has ${formation.teamCount} teams.` : null,
    ].filter(Boolean);
    sections.push(["## How the match is played", ...playLines].join("\n\n"));
  }

  const joinLines = [
    "Use the Join action on the session page and follow the host's listed arrival and equipment details.",
    facts.session.feeCents === 0 ? "The session is free." : null,
    facts.session.feeCents !== null && facts.session.feeCents > 0
      ? "Payment uses the ILWIR DuitNow QR flow; upload the receipt for host review."
      : null,
  ].filter(Boolean);
  sections.push(["## What to bring and how to join", ...joinLines].join("\n\n"));

  const faqLines = faq.flatMap((item) => [`### ${inline(item.question)}`, inline(item.answer)]);
  sections.push(["## Frequently asked questions", ...faqLines].join("\n\n"));

  if (facts.session.isEnded) {
    const recapLines = [
      facts.recap.attendanceCount !== null && facts.recap.attendanceCount > 0
        ? `${facts.recap.attendanceCount} QR-verified check-ins recorded.`
        : "No QR-verified check-in count was provided.",
      facts.recap.mvpRecorded ? "MVP has been recorded." : null,
      facts.recap.hostWriteupWordCount !== null && facts.recap.hostWriteupWordCount > 0 ? "A host recap is available." : null,
      facts.recap.photoCount !== null && facts.recap.photoCount > 0 ? `${facts.recap.photoCount} session photos recorded.` : null,
      facts.reviews.visibleConsentedCount !== null && facts.reviews.visibleConsentedCount > 0
        ? `${facts.reviews.visibleConsentedCount} visible, consented reviews.`
        : null,
    ].filter(Boolean);
    sections.push(["## After the session", ...recapLines].join("\n\n"));
  }

  const excerpt = [sportFormat, when ? `${when} MYT` : null, place].filter(Boolean).join(" · ");
  return {
    title,
    slug: facts.session.slug,
    excerpt: excerpt || facts.session.title,
    body_md: markFactSections(sections.join("\n\n")),
    faq,
  };
}
