import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve as resolvePath } from "node:path";
import {
  buildRecapSitemapEntries,
  renderRecapSitemapResponse,
  type RecapSitemapSessionRow,
} from "@/routes/sitemap-recaps[.]xml";
import { RECAP_MIN_VERIFIED_REVIEWS, RECAP_MIN_WRITEUP_WORDS } from "@/lib/recap-seo";

const NOW_MS = Date.parse("2026-10-23T12:00:00.000Z");
const ENDED_AT = "2026-10-20T14:00:00.000Z";
const FUTURE_END_AT = "2026-10-29T14:00:00.000Z";

function makeWords(count: number): string {
  return Array.from({ length: count }, (_, idx) => `recapword${idx + 1}`).join(" ");
}

describe("T184 sitemap-recaps.xml lists only qualifying recaps", () => {
  const fixtures: RecapSitemapSessionRow[] = [
    {
      id: "11111111-1111-4111-8111-111111111111",
      title: "KL Futsal Showdown",
      city: "Kuala Lumpur",
      end_at: ENDED_AT,
      updated_at: "2026-10-21T08:00:00.000Z",
      status: "completed",
      visibility: "public",
      verified_reviews: Array.from({ length: RECAP_MIN_VERIFIED_REVIEWS }, () => ({ stars: 5, reviewerKind: "verified" as const })),
    },
    {
      // Identical title, distinct session id — qualifies via write-up + photo
      id: "22222222-2222-4222-8222-222222222222",
      title: "KL Futsal Showdown",
      city: "Kuala Lumpur",
      end_at: ENDED_AT,
      updated_at: "2026-10-22T09:30:00.000Z",
      status: "completed",
      visibility: "public",
      recap_text: makeWords(RECAP_MIN_WRITEUP_WORDS),
      photo_count: 1,
    },
    {
      // Thin recap (only 1 review, short write-up) -> MUST BE EXCLUDED
      id: "33333333-3333-4333-8333-333333333333",
      title: "Thin Badminton Session",
      city: "Petaling Jaya",
      end_at: ENDED_AT,
      status: "completed",
      visibility: "public",
      verified_reviews: [{ stars: 5, reviewerKind: "verified" }],
      recap_text: "Good game.",
      photo_count: 0,
    },
    {
      // Private session with 5 reviews -> MUST BE EXCLUDED
      id: "44444444-4444-4444-8444-444444444444",
      title: "Private Padel Session",
      end_at: ENDED_AT,
      status: "completed",
      visibility: "private",
      verified_reviews: Array.from({ length: 5 }, () => ({ stars: 5, reviewerKind: "verified" as const })),
    },
    {
      // Cancelled session -> MUST BE EXCLUDED
      id: "55555555-5555-4555-8555-555555555555",
      title: "Cancelled Session",
      end_at: ENDED_AT,
      status: "cancelled",
      visibility: "public",
      verified_reviews: Array.from({ length: 5 }, () => ({ stars: 5, reviewerKind: "verified" as const })),
    },
    {
      // [QA] session -> MUST BE EXCLUDED
      id: "66666666-6666-4666-8666-666666666666",
      title: "[QA] Automated Test Session",
      end_at: ENDED_AT,
      status: "completed",
      visibility: "public",
      verified_reviews: Array.from({ length: 5 }, () => ({ stars: 5, reviewerKind: "verified" as const })),
    },
    {
      // Future / non-ended session -> MUST BE EXCLUDED
      id: "77777777-7777-4777-8777-777777777777",
      title: "Upcoming Session",
      end_at: FUTURE_END_AT,
      status: "scheduled",
      visibility: "public",
      verified_reviews: Array.from({ length: 5 }, () => ({ stars: 5, reviewerKind: "verified" as const })),
    },
  ];

  it("includes only qualifying completed public recaps and preserves both identical-title sessions by id", () => {
    const entries = buildRecapSitemapEntries(fixtures, NOW_MS);
    expect(entries.map((e) => e.path)).toEqual([
      "/sessions/11111111-1111-4111-8111-111111111111/recap",
      "/sessions/22222222-2222-4222-8222-222222222222/recap",
    ]);
    expect(entries[0].lastmod).toBe("2026-10-21");
    expect(entries[1].lastmod).toBe("2026-10-22");
  });

  it("renders valid XML containing only qualifying recap <loc> URLs", async () => {
    const response = renderRecapSitemapResponse(fixtures, NOW_MS);
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toContain("application/xml");

    const xml = await response.text();
    expect(xml).toContain(
      "<loc>https://ilwirsports.app/sessions/11111111-1111-4111-8111-111111111111/recap</loc>",
    );
    expect(xml).toContain(
      "<loc>https://ilwirsports.app/sessions/22222222-2222-4222-8222-222222222222/recap</loc>",
    );
    expect(xml).not.toContain("33333333-3333-4333-8333-333333333333");
    expect(xml).not.toContain("44444444-4444-4444-8444-444444444444");
    expect(xml).not.toContain("55555555-5555-4555-8555-555555555555");
    expect(xml).not.toContain("66666666-6666-4666-8666-666666666666");
    expect(xml).not.toContain("77777777-7777-4777-8777-777777777777");
  });

  it("wires the /sitemap-recaps.xml route handler to buildAutoRecapOnSessionEnd and renderUrlset, with no dead decision call", () => {
    const source = readFileSync(
      resolvePath(process.cwd(), "src/routes/sitemap-recaps[.]xml.ts"),
      "utf8",
    );
    expect(source).toMatch(/createFileRoute\("\/sitemap-recaps\.xml"/);
    expect(source).not.toContain("void recapIndexDecision");
    expect(source).toContain("buildAutoRecapOnSessionEnd");
    expect(source).toContain("renderUrlset");
  });
});
