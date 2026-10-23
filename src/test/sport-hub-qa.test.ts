/**
 * QA gate for sport + city hubs.
 *
 * Fails when a generated hub omits its answer-first summary, does not expose
 * the source rows behind its counts/listings, emits invalid internal links,
 * or produces FAQPage / BreadcrumbList JSON-LD that does not match the page.
 *
 * Side effect: writes `reports/sport-hub-qa.json` with per-hub
 * word/FAQ/link counts so CI artifacts include a human-readable
 * snapshot of the top 20 sport hubs and top 20 city hubs.
 */
import { describe, it, expect } from "vitest";
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

import { SPORTS, COUNTRIES } from "@/lib/seo-taxonomy";
import {
  buildSportHubContent,
  buildSportCityHubContent,
  ensureHubQuality,
  type SportHubContent,
} from "@/lib/sport-hub-content";
import type { SportHubPayload, SportCityHubPayload } from "@/lib/sports-hub.functions";
import { buildFaqJsonLd, buildBreadcrumbJsonLd } from "@/lib/seo-jsonld";
import { validateJsonLd } from "@/lib/seo-jsonld-validate";

const ORIGIN = "https://ilwirsports.app";

function mockSportPayload(slug: string, name: string): SportHubPayload {
  const cities = COUNTRIES.flatMap((c) =>
    c.primaryCities.slice(0, 2).map((cityName) => ({
      name: cityName,
      slug: cityName.toLowerCase().replace(/\s+/g, "-"),
      sessions: 3,
      clubs: 2,
    })),
  ).slice(0, 12);
  return {
    sport: { slug, name },
    cities,
    recentSessions: Array.from({ length: 8 }, (_, i) => ({
      id: `s-${i}`,
      slug: `${slug}-session-${i}`,
      title: `${name} session ${i + 1}`,
      start_at: new Date(Date.now() + i * 86400000).toISOString(),
      city: cities[i % cities.length]?.name ?? null,
      venue_name: `Venue ${i + 1}`,
    })),
    topClubs: Array.from({ length: 5 }, (_, i) => ({
      id: `c-${i}`,
      slug: `${slug}-club-${i}`,
      name: `${name} Club ${i + 1}`,
      city: cities[i]?.name ?? null,
      member_count: 50 + i * 10,
    })),
    articles: Array.from({ length: 3 }, (_, i) => ({
      slug: `${slug}-guide-${i}`,
      title: `${name} guide ${i + 1}`,
      excerpt: null,
      published_at: null,
      hero_url: null,
    })),
    hasContent: true,
  };
}

function mockCityPayload(slug: string, name: string, cityName: string): SportCityHubPayload {
  const base = mockSportPayload(slug, name);
  return {
    ...base,
    city: { name: cityName, slug: cityName.toLowerCase().replace(/\s+/g, "-") },
    indexable: true,
  };
}

type Row = {
  url: string;
  scope: "sport" | "city";
  wordCount: number;
  faqs: number;
  links: number;
  faqJsonLdOk: boolean;
  breadcrumbJsonLdOk: boolean;
  errors: string[];
};

const sportTargets = SPORTS.slice(0, 20);
const cityTargets: { sport: (typeof SPORTS)[number]; city: string }[] = [];
outer: for (const country of COUNTRIES) {
  for (const city of country.primaryCities) {
    for (const sport of SPORTS) {
      cityTargets.push({ sport, city });
      if (cityTargets.length >= 20) break outer;
    }
  }
}

function audit(
  content: SportHubContent | null,
  url: string,
  scope: Row["scope"],
  breadcrumbs: { name: string; url: string }[],
  payload: SportHubPayload | SportCityHubPayload,
): Row {
  const errors: string[] = [];
  if (!content) {
    errors.push("ensureHubQuality returned null (missing answer, FAQ or useful links)");
    return {
      url,
      scope,
      wordCount: 0,
      faqs: 0,
      links: 0,
      faqJsonLdOk: false,
      breadcrumbJsonLdOk: false,
      errors,
    };
  }
  const faqLd = buildFaqJsonLd(
    content.faqs.map((f) => ({ question: f.q, answer: f.a })),
    url,
  );
  const bcLd = buildBreadcrumbJsonLd(breadcrumbs);
  const faqRes = validateJsonLd(faqLd);
  const bcRes = validateJsonLd(bcLd);
  if (!faqRes.ok) errors.push(`FAQ JSON-LD: ${JSON.stringify(faqRes.errors)}`);
  if (!bcRes.ok) errors.push(`Breadcrumb JSON-LD: ${JSON.stringify(bcRes.errors)}`);
  if (!content.intro.trim()) errors.push("answer-first summary is empty");
  const sport = payload.sport.name.toLowerCase();
  const countsVisible =
    content.intro.includes(`${payload.recentSessions.length} upcoming public ${sport} session`) &&
    content.intro.includes(`${payload.topClubs.length} public ${sport} club`);
  if (!countsVisible) errors.push("answer-first summary does not contain the payload-backed public counts");
  const copy = [content.intro, ...content.sections.flatMap((section) => [section.heading, section.body])].join(" ");
  const rowsToShow = [
    ...payload.recentSessions.flatMap((session) => [session.title, session.venue_name, session.city]),
    ...payload.topClubs.map((club) => club.name),
    ...("city" in payload ? [] : payload.cities.map((city) => city.name)),
    ...payload.articles.map((article) => article.title),
  ].filter((value): value is string => Boolean(value));
  if (rowsToShow.some((value) => !copy.includes(value))) {
    errors.push("visible hub copy is missing one or more actual session, club, city or article values");
  }
  if (/verified hosts|identity-verified|refund policy|physically checked|attendance and on-court conduct|self-cleaning|predictable income|beginners-welcome|weekend mornings/i.test(copy)) {
    errors.push("hub copy contains unsupported host, venue, payment, attendance or schedule claims");
  }
  const requiredLinks = "city" in payload
    ? [
        `/sports/${payload.sport.slug}/${payload.city.slug}`,
        `/sports/${payload.sport.slug}`,
        `/discover?city=${payload.city.slug}`,
      ]
    : [
        `/discover?sport=${payload.sport.slug}`,
        `/clubs?sport=${payload.sport.slug}`,
        `/blog?sport=${payload.sport.slug}`,
      ];
  if (
    content.internalLinks.length === 0 ||
    content.internalLinks.some((link) => !link.label.trim() || !link.href.startsWith("/")) ||
    requiredLinks.some((href) => !content.internalLinks.some((link) => link.href === href))
  ) {
    errors.push("useful internal links are missing, malformed or not local paths");
  }
  const faqSchemaMatchesVisible =
    content.faqs.every((faq) => faq.q.trim() && faq.a.trim()) &&
    JSON.stringify(faqLd.mainEntity) ===
      JSON.stringify(content.faqs.map((faq) => ({
        "@type": "Question",
        name: faq.q,
        acceptedAnswer: { "@type": "Answer", text: faq.a },
      })));
  if (!faqSchemaMatchesVisible) errors.push("FAQPage does not exactly match complete FAQ pairs visible in the hub copy");
  return {
    url,
    scope,
    wordCount: content.wordCount,
    faqs: content.faqs.length,
    links: content.internalLinks.length,
    faqJsonLdOk: faqRes.ok,
    breadcrumbJsonLdOk: bcRes.ok,
    errors,
  };
}

const rows: Row[] = [];
for (const s of sportTargets) {
  const payload = mockSportPayload(s.slug, s.name);
  const content = ensureHubQuality(buildSportHubContent(payload));
  rows.push(
    audit(content, `${ORIGIN}/sports/${s.slug}`, "sport", [
      { name: "Home", url: ORIGIN },
      { name: "Sports", url: `${ORIGIN}/discover` },
      { name: s.name, url: `${ORIGIN}/sports/${s.slug}` },
    ], payload),
  );
}
for (const t of cityTargets) {
  const payload = mockCityPayload(t.sport.slug, t.sport.name, t.city);
  const content = ensureHubQuality(buildSportCityHubContent(payload));
  const citySlug = t.city.toLowerCase().replace(/\s+/g, "-");
  const url = `${ORIGIN}/sports/${t.sport.slug}/${citySlug}`;
  rows.push(
    audit(content, url, "city", [
      { name: "Home", url: ORIGIN },
      { name: t.sport.name, url: `${ORIGIN}/sports/${t.sport.slug}` },
      { name: t.city, url },
    ], payload),
  );
}

mkdirSync("reports", { recursive: true });
const failing = rows.filter((r) => r.errors.length > 0).length;
const summary = {
  generatedAt: new Date().toISOString(),
  thresholds: { wordCount: 1, faqs: 1, links: 1 },
  totals: {
    hubs: rows.length,
    failing,
    passing: rows.length - failing,
    avgWordCount: Math.round(rows.reduce((n, r) => n + r.wordCount, 0) / rows.length),
    avgFaqs: +(rows.reduce((n, r) => n + r.faqs, 0) / rows.length).toFixed(1),
    avgLinks: +(rows.reduce((n, r) => n + r.links, 0) / rows.length).toFixed(1),
  },
  rows,
};
writeFileSync(join("reports", "sport-hub-qa.json"), JSON.stringify(summary, null, 2));
// Mirror to public/ so the admin dashboard can fetch the latest report.
writeFileSync(join("public", "sport-hub-qa-report.json"), JSON.stringify(summary, null, 2));
// Append a compact trend row to the history file consumed by the dashboard.
const historyPath = join("public", "sport-hub-qa-history.json");
let history: any[] = [];
try {
  history = JSON.parse(readFileSync(historyPath, "utf-8"));
} catch {}
history.push({
  generatedAt: summary.generatedAt,
  totals: summary.totals,
});
history = history.slice(-90); // keep last 90 runs
writeFileSync(historyPath, JSON.stringify(history, null, 2));

describe("Sport hub QA gate", () => {
  it.each(rows)("$scope $url — factual summary/listings, complete FAQ schema and valid links", (row) => {
    expect(row.errors, row.errors.join("; ")).toEqual([]);
    expect(row.wordCount).toBeGreaterThanOrEqual(1);
    expect(row.faqs).toBeGreaterThan(0);
    expect(row.links).toBeGreaterThan(0);
    expect(row.faqJsonLdOk).toBe(true);
    expect(row.breadcrumbJsonLdOk).toBe(true);
  });

  it("sitemap-sports.xml route emits /sports/$sport(/$city) URL shape", () => {
    const src = readFileSync("src/routes/sitemap-sports[.]xml.ts", "utf-8");
    expect(src).toMatch(/\/sports\/\$\{[^}]+\}/);
    expect(src).toMatch(/\/sports\/\$\{[^}]+\}\/\$\{[^}]+\}/);
  });

  it("writes reports/sport-hub-qa.json", () => {
    expect(existsSync("reports/sport-hub-qa.json")).toBe(true);
  });
});
