import { describe, expect, it, vi } from "vitest";
import { buildReadinessReport } from "@/lib/admin-articles.functions";

/**
 * Spec 009 T027 / FR-015: Article Publish Gate Fair Guard Verification
 *
 * Verifies that:
 * 1. A complete, high-quality fixture article reaches score >= 80 and achieves verdict "ok" (valid: true).
 * 2. An incomplete draft is blocked with score < 60, verdict "block", and actionable fix hints.
 * 3. A store product article without geography can also reach score >= 80 when properly linked.
 */

// Mock Supabase admin calls for graph resolution & uniqueness checks with chainable builder
vi.mock("@/integrations/supabase/client.server", () => {
  const createBuilder = (table: string) => {
    let resolvedData: any = null;

    const b: any = {
      select: () => b,
      eq: (_col: string, val: any) => {
        if (table === "sports" && val === "badminton") {
          resolvedData = { id: "sport-badminton-uuid", name: "Badminton" };
        } else if (table === "country_sports" && val === "MY") {
          resolvedData = { top_sports: ["badminton", "football", "padel"] };
        } else if (table === "products" && val === "pro-badminton-racket") {
          resolvedData = {
            title: "ILWIR Pro Badminton Racket",
            is_active: true,
            archived_at: null,
            status: "active",
          };
        }
        return b;
      },
      neq: () => b,
      in: () => b,
      ilike: () => b,
      or: () => b,
      order: () => b,
      limit: () => b,
      maybeSingle: async () => ({ data: resolvedData, error: null }),
      single: async () => ({ data: resolvedData, error: null }),
      then: (resolve: (val: any) => void) =>
        resolve({ count: 5, data: [], error: null }),
    };
    return b;
  };

  return {
    supabaseAdmin: {
      from: (table: string) => createBuilder(table),
    },
  };
});

describe("Spec 009 T027: Article Publish Gate Fair Guard Verification", () => {
  // Generate a realistic 650-word editorial article body
  const paragraph =
    "Badminton in Kuala Lumpur offers players access to world-class courts and an active community. " +
    "Whether you are looking for social drop-in matches or competitive league training, the city provides " +
    "numerous venues equipped with BWF-approved flooring, premium lighting, and certified coaches. " +
    "Booking courts in advance is recommended, especially during peak weekday evening hours between 7 PM and 10 PM. " +
    "Many local clubs welcome visiting players and provide racket stringing and gear rentals on site. ";
  const longBody =
    paragraph.repeat(14) +
    "\n\nExplore more local opportunities: check out active [Badminton Sessions](/sessions/kuala-lumpur), " +
    "discover verified [KL Badminton Clubs](/clubs/kuala-lumpur), or read our [Venue Guide](/venues/kuala-lumpur).";

  const completeGeographyFixture = {
    title: "The Comprehensive Guide to Badminton in Kuala Lumpur: Venues, Sessions & Community",
    slug: "badminton-kuala-lumpur-guide-complete",
    sport_slug: "badminton",
    country_code: "MY",
    city: "Kuala Lumpur",
    author_name: "ILWIR Editorial",
    hero_url: "https://images.unsplash.com/photo-1626224583764-f87db24ac4ea?auto=format&fit=crop&w=1200&q=80",
    body_md: longBody,
    faq: [
      {
        q: "Where can I play badminton in Kuala Lumpur without a club membership?",
        a: "Several public and private sports centres offer pay-and-play court rentals and social pickup sessions.",
      },
      {
        q: "What is the average court rental rate in KL?",
        a: "Rates typically range between RM 25 and RM 45 per hour depending on air-conditioning and peak hours.",
      },
      {
        q: "Are non-marking court shoes strictly required?",
        a: "Yes, all verified badminton halls require rubber-soled non-marking badminton shoes to preserve court surfaces.",
      },
    ],
  };

  it("proves a complete editorial article reaches score >= 80 and achieves verdict ok", async () => {
    const report = await buildReadinessReport(completeGeographyFixture);

    // Assert fair gate thresholds
    expect(report.score).toBeGreaterThanOrEqual(80);
    expect(report.verdict).toBe("ok");
    expect(report.valid).toBe(true);
    expect(report.blockers).toHaveLength(0);

    // Verify all graph connections pass
    const passedKeys = report.checks.filter((c) => c.ok).map((c) => c.key);
    expect(passedKeys).toContain("sport");
    expect(passedKeys).toContain("country");
    expect(passedKeys).toContain("country_sport");
    expect(passedKeys).toContain("city");
    expect(passedKeys).toContain("clubs");
    expect(passedKeys).toContain("sessions");
    expect(passedKeys).toContain("author_profile");
    expect(passedKeys).toContain("internal_links");
    expect(passedKeys).toContain("body_length");
    expect(passedKeys).toContain("faq");
    expect(passedKeys).toContain("hero");
    expect(passedKeys).toContain("duplicate_exact");
  });

  it("negative control: incomplete draft is blocked with actionable fix hints and score < 60", async () => {
    const incompleteDraft = {
      title: "Draft article",
      slug: "draft-article",
      body_md: "Short unfinished draft with only a few words.",
      // Missing sport, city, country, author, hero, FAQ
    };

    const report = await buildReadinessReport(incompleteDraft);

    expect(report.score).toBeLessThan(60);
    expect(report.verdict).toBe("block");
    expect(report.valid).toBe(false);
    expect(report.blockers.length).toBeGreaterThan(0);

    // Every blocker MUST provide an actionable fix hint and clear reason
    for (const blocker of report.blockers) {
      expect(blocker.fixHint).toBeTruthy();
      expect(typeof blocker.fixHint).toBe("string");
      expect(blocker.reason).toBeTruthy();
    }
  });

  it("scores a factual concise store guide fairly when it links its real product page", async () => {
    const body =
      "## Verified buying options\n\n" +
      paragraph.repeat(5) +
      "\n\n## Check the live variant selector\n\n" +
      "Choose an actual size and check the product listing for prices and availability. " +
      "[Shop the linked racket](/product/pro-badminton-racket)";
    const report = await buildReadinessReport({
      title: "ILWIR racket buyer guide with verified product options",
      slug: "ilwir-racket-verified-buying-guide",
      sport_slug: "store",
      author_name: "ILWIR Editorial",
      hero_url: "https://ilwirsports.app/store/racket.webp",
      body_md: body,
      faq: [
        { q: "How do I choose a product?", a: "Use the live product listing." },
        { q: "Where are sizes?", a: "Check the variant selector." },
        { q: "Where can I compare packages?", a: "See the linked product details." },
      ],
    });
    expect(body.trim().split(/\s+/).length).toBeGreaterThanOrEqual(300);
    expect(body.trim().split(/\s+/).length).toBeLessThan(600);
    expect(report.checks.find((c) => c.key === "body_length")?.ok).toBe(true);
    expect(report.checks.find((c) => c.key === "internal_links")?.ok).toBe(true);
    expect(report.score).toBeGreaterThanOrEqual(80);
  });

  it("proves a complete store product article without geography also passes the publish gate (>= 80)", async () => {
    const productBody =
      "The ILWIR Pro Badminton Racket delivers unmatched accuracy, frame rigidity, and head speed for intermediate " +
      "to tournament-level players. Built with high-modulus Japanese graphite, the frame minimizes torsion on high-speed " +
      "smashes and sharp net drops. Every racket undergoes rigorous stress testing to ensure string tension consistency. " +
      "Whether competing in weekend tournaments or intensive drills, this frame provides the balance you need. " +
      "Pair it with our recommended strings for maximum durability and repulsion power. " +
      paragraph.repeat(10) +
      "\n\nGet your gear today: [Shop the ILWIR Pro Racket](/product/pro-badminton-racket), read our " +
      "[Badminton Gear Guide](/blog/badminton-gear-guide), or check our [Author Profile](/authors/ilwir-editorial).";

    const storeFixture = {
      title: "Engineered for Court Domination: The ILWIR Pro Badminton Racket Review",
      slug: "ilwir-pro-badminton-racket-review",
      sport_slug: "store", // Not geography-bound
      author_name: "ILWIR Editorial",
      hero_url: "https://images.unsplash.com/photo-1626224583764-f87db24ac4ea?auto=format&fit=crop&w=1200&q=80",
      body_md: productBody,
      faq: [
        { q: "What string tension is recommended?", a: "We recommend between 24 and 28 lbs for optimal control." },
        { q: "Does it come pre-strung?", a: "Yes, it arrives pre-strung with factory synthetic gut at 25 lbs." },
        { q: "What is the grip size?", a: "The standard grip size is G5." },
      ],
    };

    const report = await buildReadinessReport(storeFixture);

    expect(report.score).toBeGreaterThanOrEqual(80);
    expect(report.verdict).toBe("ok");
    expect(report.valid).toBe(true);
    expect(report.blockers).toHaveLength(0);
  });
});
