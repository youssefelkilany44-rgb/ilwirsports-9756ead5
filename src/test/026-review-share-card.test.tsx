/**
 * 026 / lane N5 / T055 — the host's one-tap WhatsApp share for the review link.
 *
 * The card already existed (023 RN-1b); what this file proves is the share
 * contract the owner asked for:
 *
 *   1. the action is a real `whatsapp://send` link, so one tap opens WhatsApp without any
 *      JavaScript and without an in-app browser frame;
 *   2. it opens in a new context and leaks no referrer (`noopener noreferrer`);
 *   3. the message carries the session title and the review URL, and nothing
 *      else — no phone number, no email, no user id;
 *   4. the card is reachable only for a host after the session has ended;
 *   5. it is actually mounted on the session route with the route's own link.
 *
 * Evidence class: LOCAL_TESTED (happy-dom). The `whatsapp-share-*` suites cover
 * the platform share path and stay green independently.
 */
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderInLocale } from "./support/locale-provider";
import { translate } from "@/lib/i18n";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    children,
    to,
    ...rest
  }: { children?: React.ReactNode; to?: string } & Record<string, unknown>) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
  useRouter: () => ({ preloadRoute: () => Promise.resolve() }),
}));

import { HostReviewShareCard } from "@/components/sessions/review/HostReviewShareCard";
import {
  buildReviewShareMessage,
  buildWhatsAppShareHref,
  reviewCardsFor,
} from "@/components/sessions/review/review-nudge-utils";

const REVIEW_URL = "https://ilwirsports.app/session/futsal-friday/review";
const TITLE = "Friday Futsal & Friends #2";
const CLOSES = "2026-11-05T23:59:00+08:00";
const t = (key: string, values?: Record<string, string | number>) => translate("en", key, values);

const base = {
  sessionTitle: TITLE,
  reviewUrl: REVIEW_URL,
  joinedCount: 8,
  reviewedCount: 3,
  windowEndsAt: CLOSES,
};

afterEach(cleanup);

function shareLink(): HTMLAnchorElement {
  return screen.getByRole("link", { name: /whatsapp/i }) as HTMLAnchorElement;
}

describe("T055 host WhatsApp share", () => {
  it("is a single whatsapp:// link that carries the title and the review URL", () => {
    renderInLocale(<HostReviewShareCard {...base} />, "en");

    const href = shareLink().getAttribute("href") ?? "";
    expect(href.startsWith("whatsapp://send?text=")).toBe(true);

    const message = decodeURIComponent(href.slice("whatsapp://send?text=".length));
    expect(message).toContain(TITLE);
    expect(message).toContain(REVIEW_URL);
    expect(message).toContain("XP");

    // Exactly the message the shared copy builder produces — no drift.
    expect(message).toBe(buildReviewShareMessage({ title: TITLE, url: REVIEW_URL, t }));
    expect(buildWhatsAppShareHref(message)).toBe(href);
  });

  it("opens outside the app and leaks no referrer", () => {
    renderInLocale(<HostReviewShareCard {...base} />, "en");
    const link = shareLink();

    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    // A plain anchor: no handler is needed for the tap to work.
    expect(link.getAttribute("onclick")).toBeNull();
    expect(link.getAttribute("href")).not.toContain("javascript:");
  });

  it("encodes a title with & and # so the link does not break", () => {
    renderInLocale(<HostReviewShareCard {...base} sessionTitle="Futsal & Friends #2" />, "en");
    const href = shareLink().getAttribute("href") ?? "";

    // Raw & or # in the query would truncate the message or add a fragment.
    const text = href.slice("whatsapp://send?text=".length);
    expect(text).not.toContain("&");
    expect(text).not.toContain("#");
    expect(decodeURIComponent(text)).toContain("Futsal & Friends #2");
  });

  it("carries no phone number, email or user id", () => {
    renderInLocale(<HostReviewShareCard {...base} />, "en");
    const href = shareLink().getAttribute("href") ?? "";
    const message = decodeURIComponent(href.slice("whatsapp://send?text=".length));

    expect(message).not.toMatch(/@/);
    expect(message).not.toMatch(/\+?\d{9,}/);
    expect(message).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/i);
  });

  it("renders nothing when the review URL is not a safe absolute link", () => {
    const { container } = renderInLocale(<HostReviewShareCard {...base} reviewUrl="" />, "en");
    expect(container.querySelector("[data-review-nudge='host-share']")).toBeNull();
    expect(screen.queryByRole("link", { name: /whatsapp/i })).toBeNull();
  });

  it("is offered to the host after the session, never to a player", () => {
    const host = {
      now: Date.parse("2026-11-02T22:30:00+08:00"),
      isHost: true,
      membership: null,
      reviewed: false,
      canReview: false,
      status: "completed",
      startsAt: "2026-11-02T20:00:00+08:00",
      endsAt: "2026-11-02T22:00:00+08:00",
      clockReady: true,
      reviewUrl: REVIEW_URL,
    };

    expect(reviewCardsFor(host)).toContain("host-share");
    expect(reviewCardsFor({ ...host, isHost: false })).not.toContain("host-share");
    // Before the session ends there is nothing to share yet.
    expect(reviewCardsFor({ ...host, now: Date.parse("2026-11-02T21:00:00+08:00") })).not.toContain(
      "host-share",
    );
  });

  it("is mounted on the session route with the route's own review link", () => {
    const route = readFileSync(join(process.cwd(), "src/routes/sessions.$sessionId.tsx"), "utf8");
    expect(route).toContain(
      'import { HostReviewShareCard } from "@/components/sessions/review/HostReviewShareCard";',
    );
    expect(route).toMatch(
      /reviewCardKinds\.includes\("host-share"\)[\s\S]{0,400}<HostReviewShareCard[\s\S]{0,200}reviewUrl=\{reviewLink\}/,
    );
  });
});
