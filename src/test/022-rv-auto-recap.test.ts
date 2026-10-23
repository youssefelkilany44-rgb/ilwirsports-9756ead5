import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve as resolvePath } from "node:path";
import {
  INDEXNOW_KEY,
  INDEXNOW_KEY_LOCATION,
  INDEXNOW_ENDPOINT,
  buildAutoRecapOnSessionEnd,
  pingIndexNowForRecap,
  buildRecapInternalLinks,
} from "@/lib/recap-auto.server";
import { RECAP_MIN_VERIFIED_REVIEWS, RECAP_MIN_WRITEUP_WORDS } from "@/lib/recap-seo";

const NOW_MS = Date.parse("2026-10-23T12:00:00.000Z");
const ENDED_AT = "2026-10-22T20:00:00.000Z";
const FUTURE_END_AT = "2026-10-25T20:00:00.000Z";

function makeWords(count: number): string {
  return Array.from({ length: count }, (_, idx) => `word${idx + 1}`).join(" ");
}

describe("T184 auto recap on session end — URL uniqueness and eligibility", () => {
  it("uses the canonical session id so two sessions with identical titles never collide", () => {
    const first = buildAutoRecapOnSessionEnd({
      id: "11111111-1111-4111-8111-111111111111",
      title: "Friday Night Futsal",
      city: "Kuala Lumpur",
      end_at: ENDED_AT,
      status: "completed",
      visibility: "public",
      verified_reviews: [{ stars: 5, reviewerKind: "verified" as const }, { stars: 5, reviewerKind: "verified" as const }, { stars: 4, reviewerKind: "verified" as const }],
      now: NOW_MS,
    });

    const second = buildAutoRecapOnSessionEnd({
      id: "22222222-2222-4222-8222-222222222222",
      title: "Friday Night Futsal",
      city: "Kuala Lumpur",
      end_at: ENDED_AT,
      status: "completed",
      visibility: "public",
      verified_reviews: [{ stars: 5, reviewerKind: "verified" as const }, { stars: 4, reviewerKind: "verified" as const }, { stars: 5, reviewerKind: "verified" as const }],
      now: NOW_MS,
    });

    expect(first.url).toBe(
      "https://ilwirsports.app/sessions/11111111-1111-4111-8111-111111111111/recap",
    );
    expect(second.url).toBe(
      "https://ilwirsports.app/sessions/22222222-2222-4222-8222-222222222222/recap",
    );
    expect(first.url).not.toBe(second.url);
    expect(first.canonicalUrl).toBe(first.url);
    expect(second.canonicalUrl).toBe(second.url);
  });

  it("refuses non-ended, cancelled, private, and [QA] sessions even if reviews exist", () => {
    const richReviews = [{ stars: 5, reviewerKind: "verified" as const }, { stars: 5, reviewerKind: "verified" as const }, { stars: 5, reviewerKind: "verified" as const }, { stars: 5, reviewerKind: "verified" as const }];

    const notEnded = buildAutoRecapOnSessionEnd({
      id: "aaaaaaaa-1111-4111-8111-111111111111",
      title: "Sunday Morning Padel",
      end_at: FUTURE_END_AT,
      status: "scheduled",
      visibility: "public",
      verified_reviews: richReviews,
      now: NOW_MS,
    });
    expect(notEnded.eligible).toBe(false);
    expect(notEnded.refusalReason).toBe("session_not_ended");
    expect(notEnded.qualifiesForIndex).toBe(false);

    const cancelled = buildAutoRecapOnSessionEnd({
      id: "bbbbbbbb-1111-4111-8111-111111111111",
      title: "Cancelled Badminton",
      end_at: ENDED_AT,
      status: "cancelled",
      visibility: "public",
      verified_reviews: richReviews,
      now: NOW_MS,
    });
    expect(cancelled.eligible).toBe(false);
    expect(cancelled.refusalReason).toBe("session_cancelled");
    expect(cancelled.qualifiesForIndex).toBe(false);

    const priv = buildAutoRecapOnSessionEnd({
      id: "cccccccc-1111-4111-8111-111111111111",
      title: "Private Club Match",
      end_at: ENDED_AT,
      status: "completed",
      visibility: "private",
      verified_reviews: richReviews,
      now: NOW_MS,
    });
    expect(priv.eligible).toBe(false);
    expect(priv.refusalReason).toBe("session_private");
    expect(priv.qualifiesForIndex).toBe(false);

    const qa = buildAutoRecapOnSessionEnd({
      id: "dddddddd-1111-4111-8111-111111111111",
      title: "[QA] Canary Session",
      end_at: ENDED_AT,
      status: "completed",
      visibility: "public",
      verified_reviews: richReviews,
      now: NOW_MS,
    });
    expect(qa.eligible).toBe(false);
    expect(qa.refusalReason).toBe("qa_session");
    expect(qa.qualifiesForIndex).toBe(false);
  });

  it("keeps thin recaps noindex and qualifies recaps once thresholds are met", () => {
    const thin = buildAutoRecapOnSessionEnd({
      id: "eeeeeeee-1111-4111-8111-111111111111",
      title: "Subang Futsal",
      end_at: ENDED_AT,
      status: "completed",
      visibility: "public",
      verified_reviews: [{ stars: 5, reviewerKind: "verified" as const }, { stars: 4, reviewerKind: "verified" as const }],
      write_up: "Short recap.",
      photo_count: 0,
      now: NOW_MS,
    });
    expect(thin.eligible).toBe(true);
    expect(thin.qualifiesForIndex).toBe(false);
    expect(thin.robots).toBe("noindex,nofollow");

    const byReviews = buildAutoRecapOnSessionEnd({
      id: "ffffffff-1111-4111-8111-111111111111",
      title: "Subang Futsal",
      end_at: ENDED_AT,
      status: "completed",
      visibility: "public",
      verified_reviews: Array.from({ length: RECAP_MIN_VERIFIED_REVIEWS }, () => ({ stars: 5, reviewerKind: "verified" as const })),
      now: NOW_MS,
    });
    expect(byReviews.qualifiesForIndex).toBe(true);
    expect(byReviews.decision.reason).toBe("enough_reviews");
    expect(byReviews.robots).toBe("index,follow");

    const byWriteUp = buildAutoRecapOnSessionEnd({
      id: "99999999-1111-4111-8111-111111111111",
      title: "PJ Padel Open",
      end_at: ENDED_AT,
      status: "completed",
      visibility: "public",
      write_up: makeWords(RECAP_MIN_WRITEUP_WORDS),
      photo_count: 2,
      now: NOW_MS,
    });
    expect(byWriteUp.qualifiesForIndex).toBe(true);
    expect(byWriteUp.decision.reason).toBe("write_up_with_photo");
  });
});

describe("T184 IndexNow key file and conditional ping", () => {
  it("ships a static IndexNow verification key file matching INDEXNOW_KEY", () => {
    const keyFile = readFileSync(
      resolvePath(process.cwd(), "public/ilwir-indexnow-key.txt"),
      "utf8",
    ).trim();
    expect(keyFile).toBe(INDEXNOW_KEY);
    expect(INDEXNOW_KEY_LOCATION).toBe("https://ilwirsports.app/ilwir-indexnow-key.txt");
  });

  it("never pings IndexNow for a thin recap", async () => {
    const spyFetch = vi.fn();
    const res = await pingIndexNowForRecap(
      {
        sessionId: "11111111-1111-4111-8111-111111111111",
        url: "https://ilwirsports.app/sessions/11111111-1111-4111-8111-111111111111/recap",
        qualifiesForIndex: false,
      },
      spyFetch as unknown as typeof fetch,
    );
    expect(res).toEqual({ pinged: false, reason: "below_threshold" });
    expect(spyFetch).not.toHaveBeenCalled();
  });

  it("pings IndexNow with keyLocation and canonical URL when the recap qualifies", async () => {
    const spyFetch = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    const targetUrl =
      "https://ilwirsports.app/sessions/22222222-2222-4222-8222-222222222222/recap";

    const res = await pingIndexNowForRecap(
      {
        sessionId: "22222222-2222-4222-8222-222222222222",
        url: targetUrl,
        qualifiesForIndex: true,
      },
      spyFetch as unknown as typeof fetch,
    );

    expect(res).toEqual({
      pinged: true,
      reason: "submitted",
      status: 200,
      keyLocation: INDEXNOW_KEY_LOCATION,
      url: targetUrl,
    });
    expect(spyFetch).toHaveBeenCalledTimes(1);
    const [calledEndpoint, init] = spyFetch.mock.calls[0];
    expect(calledEndpoint).toBe(INDEXNOW_ENDPOINT);
    const payload = JSON.parse(String(init.body));
    expect(payload).toEqual({
      host: "ilwirsports.app",
      key: INDEXNOW_KEY,
      keyLocation: INDEXNOW_KEY_LOCATION,
      urlList: [targetUrl],
    });
  });
});

describe("T184 internal links for host profile, city hub, and /journal", () => {
  const candidates = [
    {
      sessionId: "11111111-1111-4111-8111-111111111111",
      title: "KL Friday Futsal",
      city: "Kuala Lumpur",
      hostId: "host-a",
      qualifiesForIndex: true,
    },
    {
      sessionId: "22222222-2222-4222-8222-222222222222",
      title: "Thin Session",
      city: "Kuala Lumpur",
      hostId: "host-a",
      qualifiesForIndex: false,
    },
    {
      sessionId: "33333333-3333-4333-8333-333333333333",
      title: "Subang Padel Night",
      city: "Subang",
      hostId: "host-b",
      qualifiesForIndex: true,
    },
  ];

  it("includes only qualifying recaps and links to /sessions/$id/recap", () => {
    const all = buildRecapInternalLinks(candidates);
    expect(all).toHaveLength(2);
    expect(all.map((l) => l.href)).toEqual([
      "/sessions/11111111-1111-4111-8111-111111111111/recap",
      "/sessions/33333333-3333-4333-8333-333333333333/recap",
    ]);
    expect(all[0].surfaces).toEqual(["host_profile", "journal", "city_hub"]);
  });

  it("filters internal links by city and hostId", () => {
    const klOnly = buildRecapInternalLinks(candidates, { city: "kuala lumpur" });
    expect(klOnly).toHaveLength(1);
    expect(klOnly[0].sessionId).toBe("11111111-1111-4111-8111-111111111111");

    const hostB = buildRecapInternalLinks(candidates, { hostId: "host-b" });
    expect(hostB).toHaveLength(1);
    expect(hostB[0].sessionId).toBe("33333333-3333-4333-8333-333333333333");
  });
});
