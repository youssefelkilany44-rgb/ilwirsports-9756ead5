/**
 * Deterministic, payload-grounded copy for public sport and sport-city hubs.
 * Every count and listing below comes from the public rows passed by the route
 * loader; this module does not infer platform policies or session formats.
 */

import type { SportHubPayload, SportCityHubPayload } from "./sports-hub.functions";

export interface SportHubContent {
  intro: string;
  sections: { heading: string; body: string }[];
  faqs: { q: string; a: string }[];
  internalLinks: { label: string; href: string }[];
  wordCount: number;
}

const countWords = (value: string) => value.trim().split(/\s+/).filter(Boolean).length;

function listEnglish(items: string[]): string {
  if (items.length === 0) return "";
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

function sessionLabel(session: SportHubPayload["recentSessions"][number]): string {
  const place = [session.venue_name, session.city].filter(Boolean).join(", ");
  return place ? `${session.title} (${place})` : session.title;
}

function listingSentence(items: string[], emptyText: string): string {
  return items.length ? `Shown here: ${listEnglish(items)}.` : emptyText;
}

function makeContent(
  intro: string,
  sections: SportHubContent["sections"],
  faqs: SportHubContent["faqs"],
  internalLinks: SportHubContent["internalLinks"],
): SportHubContent {
  const wordCount = countWords(intro) + sections.reduce((total, section) => {
    return total + countWords(section.heading) + countWords(section.body);
  }, 0);
  return { intro, sections, faqs, internalLinks, wordCount };
}

export function buildSportHubContent(d: SportHubPayload): SportHubContent {
  const sport = d.sport.name;
  const sportLower = sport.toLowerCase();
  const sessionN = d.recentSessions.length;
  const clubN = d.topClubs.length;
  const sessionNames = d.recentSessions.map(sessionLabel);
  const clubNames = d.topClubs.map((club) => club.name);
  const cityNames = d.cities.map((city) => city.name);
  const articleTitles = d.articles.map((article) => article.title);

  const intro = `The current ${sport} lists show ${sessionN} upcoming public ${sportLower} session${sessionN === 1 ? "" : "s"} and ${clubN} public ${sportLower} club${clubN === 1 ? "" : "s"}.`;
  const sections: SportHubContent["sections"] = [
    {
      heading: `Upcoming public ${sportLower} sessions`,
      body: `${sessionN} upcoming public ${sportLower} session${sessionN === 1 ? " is" : "s are"} shown in the current list. ${listingSentence(sessionNames, "No upcoming public sessions are currently listed.")}`,
    },
    {
      heading: `Public ${sportLower} clubs`,
      body: `${clubN} public ${sportLower} club${clubN === 1 ? " is" : "s are"} shown in the current list. ${listingSentence(clubNames, "No public clubs are currently listed.")}`,
    },
    {
      heading: `${sport} city links`,
      body: listingSentence(cityNames, "No city links are currently shown for this sport."),
    },
    ...(articleTitles.length
      ? [{
          heading: `Published ${sportLower} articles`,
          body: listingSentence(articleTitles, "No published articles are currently listed."),
        }]
      : []),
  ];
  const faqs = [
    {
      q: `How many upcoming public ${sportLower} sessions are shown here?`,
      a: `${sessionN} upcoming public ${sportLower} session${sessionN === 1 ? " is" : "s are"} shown in the current list.`,
    },
    {
      q: `How many public ${sportLower} clubs are shown here?`,
      a: `${clubN} public ${sportLower} club${clubN === 1 ? " is" : "s are"} shown in the current list.`,
    },
  ];
  const internalLinks: SportHubContent["internalLinks"] = [
    { label: `All ${sport} sessions`, href: `/discover?sport=${d.sport.slug}` },
    { label: `${sport} clubs`, href: `/clubs?sport=${d.sport.slug}` },
    { label: `${sport} articles`, href: `/blog?sport=${d.sport.slug}` },
    ...d.cities.map((city) => ({ label: `${sport} in ${city.name}`, href: `/sports/${d.sport.slug}/${city.slug}` })),
    ...d.topClubs.map((club) => ({ label: club.name, href: `/club/${club.slug}` })),
    ...d.articles.map((article) => ({ label: article.title, href: `/blog/${article.slug}` })),
  ];

  return makeContent(intro, sections, faqs, internalLinks);
}

export function buildSportCityHubContent(d: SportCityHubPayload): SportHubContent {
  const sport = d.sport.name;
  const sportLower = sport.toLowerCase();
  const city = d.city.name;
  const sessionN = d.recentSessions.length;
  const clubN = d.topClubs.length;
  const sessionNames = d.recentSessions.map(sessionLabel);
  const clubNames = d.topClubs.map((club) => club.name);
  const articleTitles = d.articles.map((article) => article.title);

  const intro = `The current ${sport} lists in ${city} show ${sessionN} upcoming public ${sportLower} session${sessionN === 1 ? "" : "s"} and ${clubN} public ${sportLower} club${clubN === 1 ? "" : "s"}.`;
  const sections: SportHubContent["sections"] = [
    {
      heading: `Upcoming public ${sportLower} sessions in ${city}`,
      body: `${sessionN} upcoming public ${sportLower} session${sessionN === 1 ? " is" : "s are"} shown for ${city}. ${listingSentence(sessionNames, `No upcoming public sessions are currently listed for ${city}.`)}`,
    },
    {
      heading: `Public ${sportLower} clubs shown for ${city}`,
      body: `${clubN} public ${sportLower} club${clubN === 1 ? " is" : "s are"} shown for ${city}. ${listingSentence(clubNames, `No public clubs are currently listed for ${city}.`)}`,
    },
    ...(articleTitles.length
      ? [{
          heading: `Published ${sportLower} articles shown for ${city}`,
          body: listingSentence(articleTitles, "No published articles are currently listed."),
        }]
      : []),
  ];
  const faqs = [
    {
      q: `How many upcoming public ${sportLower} sessions are listed in ${city}?`,
      a: `${sessionN} upcoming public ${sportLower} session${sessionN === 1 ? " is" : "s are"} currently shown in ${city}.`,
    },
    {
      q: `How many public ${sportLower} clubs are listed in ${city}?`,
      a: `${clubN} public ${sportLower} club${clubN === 1 ? " is" : "s are"} currently shown in ${city}.`,
    },
  ];
  const internalLinks: SportHubContent["internalLinks"] = [
    { label: `All ${sport} in ${city}`, href: `/sports/${d.sport.slug}/${d.city.slug}` },
    { label: `${sport} hub`, href: `/sports/${d.sport.slug}` },
    { label: `${city} sessions (all sports)`, href: `/discover?city=${d.city.slug}` },
    ...d.topClubs.map((club) => ({ label: club.name, href: `/club/${club.slug}` })),
    ...d.recentSessions.map((session) => ({
      label: session.title,
      href: session.slug ? `/session/${session.slug}` : `/sessions/${session.id}`,
    })),
    ...d.articles.map((article) => ({ label: article.title, href: `/blog/${article.slug}` })),
  ];

  return makeContent(intro, sections, faqs, internalLinks);
}

/** A hub needs a factual answer, visible FAQ pairs and useful internal links. */
export function ensureHubQuality(content: SportHubContent): SportHubContent | null {
  if (!content.intro.trim() || content.sections.length === 0) return null;
  if (content.faqs.length < 2 || content.internalLinks.length < 3) return null;
  if (content.faqs.some((faq) => !faq.q.trim() || !faq.a.trim())) return null;
  if (content.internalLinks.some((link) => !link.label.trim() || !link.href.startsWith("/"))) return null;
  return content;
}