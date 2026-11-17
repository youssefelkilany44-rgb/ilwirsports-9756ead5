/**
 * 023 RN-1b: the review nudge. Three presentational components, not wired into any route yet:
 * ReviewHeadsUpCard (before a session ends), HostReviewShareCard and PlayerReviewCta (after it ends).
 *
 * Rules pinned here:
 *   1. Copy never states an XP figure. The words are "earns XP".
 *   2. The progress line uses only the numbers passed in, and is hidden when joinedCount is 0.
 *   3. The WhatsApp link encodes the whole message, so a title with &, # and Arabic survives the round trip.
 *   4. Dismissal is kept per audience and session start, and the card still renders when localStorage throws.
 *   5. Copy announces through a live region, and the fallback leaves the link selectable.
 *   6. Layout uses logical properties only (RTL-safe), and all motion is motion-safe.
 */
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderInLocale } from "./support/locale-provider";
import { LOCALES, translate } from "@/lib/i18n";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    children,
    to,
    search: _s,
    params: _p,
    preload: _pl,
    preloadDelay: _pd,
    ...rest
  }: { children?: React.ReactNode; to?: string } & Record<string, unknown>) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
  useRouter: () => ({ preloadRoute: () => Promise.resolve() }),
}));

import { ReviewHeadsUpCard } from "@/components/sessions/review/ReviewHeadsUpCard";
import { HostReviewShareCard } from "@/components/sessions/review/HostReviewShareCard";
import { PlayerReviewCta } from "@/components/sessions/review/PlayerReviewCta";
import {
  buildReviewShareMessage,
  buildWhatsAppShareHref,
  formatReviewNudgeWhen,
  internalPathFor,
  reviewNudgeStorageKey,
  reviewProgressCounts,
  reviewCardsFor,
} from "@/components/sessions/review/review-nudge-utils";

const REVIEW_DIR = join(__dirname, "..", "components", "sessions", "review");
const COMPONENT_FILES = ["ReviewHeadsUpCard.tsx", "HostReviewShareCard.tsx", "PlayerReviewCta.tsx"];

const STARTS = "2026-11-02T20:00:00+08:00";
const OPENS = "2026-11-02T22:00:00+08:00";
const CLOSES = "2026-11-05T23:59:00+08:00";
const REVIEW_URL = "https://ilwirsports.app/session/futsal-friday/review";
const HOST_TITLE = "Your review link arrives after the session";
const PLAYER_TITLE = "You can review this session after it ends";

const en = (key: string, values?: Record<string, string | number>) => translate("en", key, values);

/** Every key the three components and the share message can show, plus the plural variants. */
const NUDGE_KEYS = [
  "sessions.reviewNudge.heads.eyebrow",
  "sessions.reviewNudge.host.title",
  "sessions.reviewNudge.host.step1",
  "sessions.reviewNudge.host.step2",
  "sessions.reviewNudge.host.step3",
  "sessions.reviewNudge.player.title",
  "sessions.reviewNudge.player.step1",
  "sessions.reviewNudge.earnsXp",
  "sessions.reviewNudge.starts",
  "sessions.reviewNudge.opens",
  "sessions.reviewNudge.gotIt",
  "sessions.reviewNudge.progress",
  "sessions.reviewNudge.progress.one",
  "sessions.reviewNudge.progress.other",
  "sessions.reviewNudge.share.eyebrow",
  "sessions.reviewNudge.share.title",
  "sessions.reviewNudge.share.body",
  "sessions.reviewNudge.share.linkLabel",
  "sessions.reviewNudge.share.whatsapp",
  "sessions.reviewNudge.share.copy",
  "sessions.reviewNudge.share.copied",
  "sessions.reviewNudge.share.copyFailed",
  "sessions.reviewNudge.share.message",
  "sessions.reviewNudge.share.messageNoTitle",
  "sessions.reviewNudge.closes",
  "sessions.reviewNudge.cta.title",
  "sessions.reviewNudge.cta.button",
  "sessions.reviewNudge.cta.thanks",
];

function setGlobal(target: object, prop: string, value: unknown) {
  Object.defineProperty(target, prop, { value, configurable: true, writable: true });
}

function clearGlobal(target: object, prop: string) {
  Reflect.deleteProperty(target, prop);
}

/** A class is un-gated motion when it animates, scales or rotates without `motion-safe:`. */
function isUngatedMotion(token: string): boolean {
  const motionful = /(^|:)animate-/.test(token) || /(^|:)(scale|rotate)-/.test(token);
  return motionful && !token.startsWith("motion-safe:");
}

function classTokens(root: ParentNode): string[] {
  return Array.from(root.querySelectorAll<HTMLElement>("*"))
    .flatMap((el) => (el.getAttribute("class") ?? "").split(/\s+/))
    .filter(Boolean);
}

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  clearGlobal(navigator, "clipboard");
  clearGlobal(document, "execCommand");
  window.localStorage.clear();
});

describe("023 RN-1b · ReviewHeadsUpCard (before the session ends)", () => {
  it("host variant: a labelled region, three steps and the host copy", () => {
    renderInLocale(
      <ReviewHeadsUpCard audience="host" startsAt={STARTS} reviewsOpenAt={OPENS} />,
      "en",
    );
    const region = screen.getByRole("region", { name: HOST_TITLE });
    expect(screen.getByRole("heading", { level: 2, name: HOST_TITLE })).toBeTruthy();
    expect(within(region).getAllByRole("listitem")).toHaveLength(3);
    expect(region.textContent).toContain("When the session ends, the review link appears here.");
    expect(region.textContent).toContain(
      "Share it in your players' WhatsApp group so they can review.",
    );
    expect(region.textContent).toContain("separately from QR verification.");
  });

  it("player variant: two steps, says reviewing earns XP, and never shows the host copy", () => {
    renderInLocale(
      <ReviewHeadsUpCard audience="player" startsAt={STARTS} reviewsOpenAt={OPENS} />,
      "en",
    );
    const region = screen.getByRole("region", { name: PLAYER_TITLE });
    expect(within(region).getAllByRole("listitem")).toHaveLength(2);
    expect(region.textContent).toContain("Joined non-host player reviews confirm community attendance (+40 XP) and earn 10 review XP; this is not QR verification.");
    expect(region.textContent).not.toContain("WhatsApp");
    expect(region.textContent).not.toContain("review link appears here");
  });

  it("shows the dates it was given in Malaysia time, and omits the lines it was not given", () => {
    const { unmount } = renderInLocale(
      <ReviewHeadsUpCard audience="host" startsAt={STARTS} reviewsOpenAt={OPENS} />,
      "en",
    );
    expect(screen.getByText(/^Starts .*Nov.*8:00\s*PM/)).toBeTruthy();
    expect(screen.getByText(/^Reviews open .*Nov.*10:00\s*PM/)).toBeTruthy();
    unmount();
    renderInLocale(
      <ReviewHeadsUpCard audience="host" startsAt={null} reviewsOpenAt={null} />,
      "en",
    );
    expect(screen.queryByText(/^Starts /)).toBeNull();
    expect(screen.queryByText(/^Reviews open /)).toBeNull();
    expect(screen.getByRole("region", { name: HOST_TITLE })).toBeTruthy();
  });

  it("'Got it' is a named button that hides the card and remembers the choice", () => {
    renderInLocale(
      <ReviewHeadsUpCard audience="host" startsAt={STARTS} reviewsOpenAt={OPENS} />,
      "en",
    );
    fireEvent.click(screen.getByRole("button", { name: "Got it" }));
    expect(screen.queryByRole("region", { name: HOST_TITLE })).toBeNull();
    expect(window.localStorage.getItem(reviewNudgeStorageKey("host", STARTS))).toBe("dismissed");
  });

  it("stays hidden on the next visit for the same audience and session start", () => {
    window.localStorage.setItem(reviewNudgeStorageKey("host", STARTS), "dismissed");
    renderInLocale(
      <ReviewHeadsUpCard audience="host" startsAt={STARTS} reviewsOpenAt={OPENS} />,
      "en",
    );
    expect(screen.queryByRole("region")).toBeNull();
  });

  it("a player's dismissal does not hide the host card for the same session", () => {
    window.localStorage.setItem(reviewNudgeStorageKey("player", STARTS), "dismissed");
    renderInLocale(
      <ReviewHeadsUpCard audience="host" startsAt={STARTS} reviewsOpenAt={OPENS} />,
      "en",
    );
    expect(screen.getByRole("region", { name: HOST_TITLE })).toBeTruthy();
  });

  it("a different session start is a different reminder, so an old dismissal does not hide it", () => {
    window.localStorage.setItem(reviewNudgeStorageKey("host", STARTS), "dismissed");
    renderInLocale(
      <ReviewHeadsUpCard
        audience="host"
        startsAt="2026-11-09T20:00:00+08:00"
        reviewsOpenAt={null}
      />,
      "en",
    );
    expect(screen.getByRole("region", { name: HOST_TITLE })).toBeTruthy();
  });

  it("still renders, and still hides for this visit, when localStorage throws", () => {
    // Swap the window.localStorage getter for storage that throws only on review-nudge keys. Every other key
    // delegates to the real storage, so the locale store still works. Spying on Storage.prototype does not
    // intercept window.localStorage in this environment, so the getter is used.
    const real = window.localStorage;
    const blocked = {
      getItem: (key: string) => {
        if (key.startsWith("ilwir:review-nudge")) throw new Error("storage blocked");
        return real.getItem(key);
      },
      setItem: (key: string, value: string) => {
        if (key.startsWith("ilwir:review-nudge")) throw new Error("storage blocked");
        real.setItem(key, value);
      },
    } as unknown as Storage;
    const storage = vi.spyOn(window, "localStorage", "get").mockReturnValue(blocked);
    renderInLocale(
      <ReviewHeadsUpCard audience="player" startsAt={STARTS} reviewsOpenAt={OPENS} />,
      "en",
    );
    expect(storage).toHaveBeenCalled();
    expect(screen.getByRole("region", { name: PLAYER_TITLE })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Got it" }));
    expect(storage.mock.calls.length).toBeGreaterThan(1);
    expect(screen.queryByRole("region", { name: PLAYER_TITLE })).toBeNull();
  });

  it("uses no physical side classes and no un-gated motion", () => {
    const { container } = renderInLocale(
      <ReviewHeadsUpCard audience="player" startsAt={STARTS} reviewsOpenAt={OPENS} />,
      "en",
    );
    expect(classTokens(container).filter(isUngatedMotion)).toEqual([]);
  });
});

describe("023 RN-1b · HostReviewShareCard (after the session ends)", () => {
  const base = {
    sessionTitle: "Futsal Friday",
    reviewUrl: REVIEW_URL,
    joinedCount: 5,
    reviewedCount: 2,
    windowEndsAt: CLOSES,
  };

  it("shares a WhatsApp link whose text names the session, the link and XP, with no emoji", () => {
    renderInLocale(<HostReviewShareCard {...base} />, "en");
    const link = screen.getByRole("link", { name: "Share on WhatsApp" });
    const expected = buildReviewShareMessage({ title: "Futsal Friday", url: REVIEW_URL, t: en });
    expect(link.getAttribute("href")).toBe(buildWhatsAppShareHref(expected));
    expect(new URL(link.getAttribute("href") ?? "").searchParams.get("text")).toBe(expected);
    expect(expected).toContain("Futsal Friday");
    expect(expected).toContain(REVIEW_URL);
    expect(expected).toMatch(/Joined non-host reviews confirm community attendance/);
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
  });

  it("encodes a title with &, # and Arabic so the whole message survives the round trip", () => {
    const title = "Futsal & Friends #7 جولة الجمعة";
    renderInLocale(<HostReviewShareCard {...base} sessionTitle={title} />, "en");
    const href = screen.getByRole("link", { name: "Share on WhatsApp" }).getAttribute("href") ?? "";
    expect(href.startsWith("whatsapp://send?text=")).toBe(true);
    expect(href).toContain("%26");
    expect(href).toContain("%23");
    const text = new URL(href).searchParams.get("text") ?? "";
    expect(text).toContain(title);
    expect(text).toContain(REVIEW_URL);
  });

  it("progress line reads N of M players reviewed from the real numbers, singular for one", () => {
    const { unmount } = renderInLocale(<HostReviewShareCard {...base} />, "en");
    expect(screen.getByText("2 of 5 players reviewed")).toBeTruthy();
    unmount();
    renderInLocale(<HostReviewShareCard {...base} joinedCount={1} reviewedCount={1} />, "en");
    expect(screen.getByText("1 of 1 player reviewed")).toBeTruthy();
  });

  it("hides the progress line when nobody has joined yet, but keeps the share actions", () => {
    renderInLocale(<HostReviewShareCard {...base} joinedCount={0} reviewedCount={0} />, "en");
    expect(screen.queryByText(/of 0 players? reviewed/)).toBeNull();
    expect(screen.getByRole("link", { name: "Share on WhatsApp" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Copy link" })).toBeTruthy();
  });

  it("never shows more reviews than joined players, and treats a bad count as zero", () => {
    const { unmount } = renderInLocale(
      <HostReviewShareCard {...base} joinedCount={3} reviewedCount={7} />,
      "en",
    );
    expect(screen.getByText("3 of 3 players reviewed")).toBeTruthy();
    unmount();
    renderInLocale(
      <HostReviewShareCard {...base} joinedCount={Number.NaN} reviewedCount={4} />,
      "en",
    );
    expect(screen.queryByText(/players? reviewed/)).toBeNull();
  });

  it("renders the progress line in Arabic with the locale's own wording", () => {
    renderInLocale(<HostReviewShareCard {...base} />, "ar");
    expect(screen.getByText("تقييمات اللاعبين: 2 من 5")).toBeTruthy();
    expect(screen.getByRole("link", { name: "مشاركة عبر واتساب" })).toBeTruthy();
  });

  it("copies the link through the clipboard and announces 'Link copied' in a live region", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    setGlobal(navigator, "clipboard", { writeText });
    renderInLocale(<HostReviewShareCard {...base} />, "en");
    expect(screen.getByRole("status").getAttribute("aria-live")).toBe("polite");
    fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Link copied"));
    expect(writeText).toHaveBeenCalledWith(REVIEW_URL);
  });

  it("falls back to a selection copy when the Clipboard API is missing", async () => {
    setGlobal(navigator, "clipboard", undefined);
    const execCommand = vi.fn(() => true);
    setGlobal(document, "execCommand", execCommand);
    renderInLocale(<HostReviewShareCard {...base} />, "en");
    fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Link copied"));
    expect(execCommand).toHaveBeenCalledWith("copy");
  });

  it("says so, and keeps the link selectable, when copying fails", async () => {
    setGlobal(navigator, "clipboard", {
      writeText: vi.fn().mockRejectedValue(new Error("denied")),
    });
    setGlobal(
      document,
      "execCommand",
      vi.fn(() => false),
    );
    renderInLocale(<HostReviewShareCard {...base} />, "en");
    fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "Couldn't copy. Select the link above and copy it.",
      ),
    );
    const input = screen.getByRole("textbox", { name: "Review link" }) as HTMLInputElement;
    expect(input.value).toBe(REVIEW_URL);
    expect(input.readOnly).toBe(true);
  });

  it("names the day the review window closes, quietly, and omits the line when no date is given", () => {
    const { unmount } = renderInLocale(<HostReviewShareCard {...base} />, "en");
    expect(screen.getByText(/^Reviews stay open until .*Nov.*11:59\s*PM/)).toBeTruthy();
    unmount();
    renderInLocale(<HostReviewShareCard {...base} windowEndsAt={null} />, "en");
    expect(screen.queryByText(/^Reviews stay open until/)).toBeNull();
  });

  it("renders nothing when there is no review link to share", () => {
    renderInLocale(<HostReviewShareCard {...base} reviewUrl="" />, "en");
    expect(screen.queryByRole("region")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("keeps names, roles and the live region intact under an RTL direction", () => {
    renderInLocale(
      <div dir="rtl">
        <HostReviewShareCard {...base} />
      </div>,
      "ar",
    );
    expect(screen.getByRole("link", { name: "مشاركة عبر واتساب" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "نسخ الرابط" })).toBeTruthy();
    expect(screen.getByRole("status")).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "رابط التقييم" })).toBeTruthy();
  });

  it("uses no un-gated motion and no transition-all", () => {
    const { container } = renderInLocale(<HostReviewShareCard {...base} />, "en");
    const tokens = classTokens(container);
    expect(tokens.filter(isUngatedMotion)).toEqual([]);
    expect(tokens).not.toContain("transition-all");
  });
});

describe("023 RN-1b · PlayerReviewCta (after the session ends)", () => {
  it("links to the review page under its name, and says reviewing counts you as played and earns XP", () => {
    renderInLocale(
      <PlayerReviewCta reviewUrl={REVIEW_URL} windowEndsAt={CLOSES} alreadyReviewed={false} />,
      "en",
    );
    expect(screen.getByRole("region", { name: "Played in this session?" })).toBeTruthy();
    const link = screen.getByRole("link", { name: "Review this session" });
    expect(link.getAttribute("href")).toBe("/session/futsal-friday/review");
    expect(screen.getByText("Joined non-host player reviews confirm community attendance (+40 XP) and earn 10 review XP; this is not QR verification.")).toBeTruthy();
    expect(screen.getByText(/^Reviews stay open until .*Nov.*11:59\s*PM/)).toBeTruthy();
  });

  it("omits the closing-date line when no window end is given", () => {
    renderInLocale(
      <PlayerReviewCta reviewUrl={REVIEW_URL} windowEndsAt={null} alreadyReviewed={false} />,
      "en",
    );
    expect(screen.queryByText(/^Reviews stay open until/)).toBeNull();
    expect(screen.getByRole("link", { name: "Review this session" })).toBeTruthy();
  });

  it("a player who has already reviewed sees a thank-you and no button", () => {
    renderInLocale(
      <PlayerReviewCta reviewUrl={REVIEW_URL} windowEndsAt={CLOSES} alreadyReviewed />,
      "en",
    );
    expect(screen.getByText("Thank you. Your review is in.")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("keeps an external review URL as a plain link to that exact address", () => {
    renderInLocale(
      <PlayerReviewCta
        reviewUrl="https://example.org/session/x/review"
        windowEndsAt={null}
        alreadyReviewed={false}
      />,
      "en",
    );
    expect(screen.getByRole("link", { name: "Review this session" }).getAttribute("href")).toBe(
      "https://example.org/session/x/review",
    );
  });

  it("renders no link for an empty or unsafe review URL", () => {
    const { unmount } = renderInLocale(
      <PlayerReviewCta reviewUrl="" windowEndsAt={CLOSES} alreadyReviewed={false} />,
      "en",
    );
    expect(screen.queryByRole("link")).toBeNull();
    unmount();
    renderInLocale(
      <PlayerReviewCta
        reviewUrl="javascript:alert(1)"
        windowEndsAt={CLOSES}
        alreadyReviewed={false}
      />,
      "en",
    );
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("uses no un-gated motion", () => {
    const { container } = renderInLocale(
      <PlayerReviewCta reviewUrl={REVIEW_URL} windowEndsAt={CLOSES} alreadyReviewed={false} />,
      "en",
    );
    expect(classTokens(container).filter(isUngatedMotion)).toEqual([]);
  });
});

describe("023 RN-1b · buildReviewShareMessage (pure)", () => {
  it("names the title and the link, and says reviewing counts you as played and earns XP", () => {
    const message = buildReviewShareMessage({ title: "Futsal Friday", url: REVIEW_URL, t: en });
    expect(message).toBe(
      `Thank you for joining Futsal Friday. Share your honest review: ${REVIEW_URL}. Joined non-host reviews confirm community attendance (+40 XP), not QR verification.`,
    );
  });

  it("trims the title, and uses the no-title wording when the title is blank", () => {
    expect(
      buildReviewShareMessage({ title: "  Futsal Friday  ", url: REVIEW_URL, t: en }),
    ).toContain("joining Futsal Friday.");
    expect(buildReviewShareMessage({ title: "   ", url: REVIEW_URL, t: en })).toBe(
      `Thank you for joining. Share your honest review: ${REVIEW_URL}. Joined non-host reviews confirm community attendance (+40 XP), not QR verification.`,
    );
  });

  it("uses the translator it is given, so the message follows the viewer's language", () => {
    const ar = buildReviewShareMessage({
      title: "كرة القدم",
      url: REVIEW_URL,
      t: (key, values) => translate("ar", key, values),
    });
    expect(ar).toContain("كرة القدم");
    expect(ar).toContain(REVIEW_URL);
    expect(ar).not.toContain("Thank you");
  });

  it("is emoji-free and describes +40 community attendance XP separately from QR across all locales", () => {
    for (const locale of LOCALES) {
      const message = buildReviewShareMessage({
        title: "Futsal Friday",
        url: REVIEW_URL,
        t: (key, values) => translate(locale, key, values),
      });
      expect(message, locale).not.toMatch(/\p{Extended_Pictographic}/u);
      expect(message, locale).toContain("+40 XP");
      expect(message, locale).toMatch(/QR/i);
    }
  });
});

describe("023 RN-1b · pure helpers", () => {
  it("reviewProgressCounts keeps real counts, clamps reviewed to joined, and floors bad input to zero", () => {
    expect(reviewProgressCounts(5, 2)).toEqual({ joined: 5, reviewed: 2 });
    expect(reviewProgressCounts(0, 4)).toEqual({ joined: 0, reviewed: 0 });
    expect(reviewProgressCounts(3, 7)).toEqual({ joined: 3, reviewed: 3 });
    expect(reviewProgressCounts(-1, -2)).toEqual({ joined: 0, reviewed: 0 });
    expect(reviewProgressCounts(Number.NaN, 1)).toEqual({ joined: 0, reviewed: 0 });
    expect(reviewProgressCounts(2.7, 1.2)).toEqual({ joined: 2, reviewed: 1 });
  });

  it("formatReviewNudgeWhen returns an empty string for a missing or invalid date", () => {
    expect(formatReviewNudgeWhen(null, "en")).toBe("");
    expect(formatReviewNudgeWhen(undefined, "en")).toBe("");
    expect(formatReviewNudgeWhen("not a date", "en")).toBe("");
  });

  it("formatReviewNudgeWhen shows Malaysia time with Latin digits in every locale", () => {
    expect(formatReviewNudgeWhen(STARTS, "en")).toMatch(/Nov.*8:00\s*PM/);
    const ar = formatReviewNudgeWhen(STARTS, "ar");
    expect(ar).toContain("8:00");
    expect(ar).not.toMatch(/[٠-٩]/);
  });

  it("internalPathFor turns same-origin links into router paths and rejects everything else", () => {
    expect(internalPathFor(REVIEW_URL, "https://ilwirsports.app")).toBe(
      "/session/futsal-friday/review",
    );
    expect(internalPathFor("/session/x/review?ref=wa#top", "https://ilwirsports.app")).toBe(
      "/session/x/review?ref=wa#top",
    );
    expect(internalPathFor("https://evil.example/x", "https://ilwirsports.app")).toBeNull();
    expect(internalPathFor("javascript:alert(1)", "https://ilwirsports.app")).toBeNull();
  });

  it("reviewNudgeStorageKey separates audiences and session starts, and has a fallback for no start", () => {
    expect(reviewNudgeStorageKey("host", STARTS)).not.toBe(reviewNudgeStorageKey("player", STARTS));
    expect(reviewNudgeStorageKey("host", STARTS)).not.toBe(
      reviewNudgeStorageKey("host", "2026-11-09T20:00:00+08:00"),
    );
    expect(reviewNudgeStorageKey("player", null)).toContain("undated");
  });

  it("NEGATIVE CONTROL: a naive unencoded WhatsApp URL would lose the title after & and #", () => {
    const message = buildReviewShareMessage({
      title: "Futsal & Friends #7",
      url: REVIEW_URL,
      t: en,
    });
    const naive = `https://wa.me/?text=${message}`;
    expect(new URL(naive).searchParams.get("text")).not.toBe(message);
    expect(new URL(buildWhatsAppShareHref(message)).searchParams.get("text")).toBe(message);
  });

  it("NEGATIVE CONTROL: the progress clamp is not vacuous", () => {
    expect(reviewProgressCounts(3, 7).reviewed).not.toBe(7);
  });
});

describe("023 RN-1b · copy, keys and layout guards", () => {
  it("every nudge key resolves in every locale, and no non-English locale repeats the English", () => {
    const problems: string[] = [];
    const values = { count: 2, reviewed: 1, when: "X", title: "X", url: "X" };
    for (const key of NUDGE_KEYS) {
      const english = translate("en", key, values);
      for (const locale of LOCALES) {
        const value = translate(locale, key, values);
        if (!value.trim() || value === key) problems.push(`${locale} ${key} unresolved`);
        if (locale !== "en" && value === english) problems.push(`${locale} ${key} is English`);
      }
    }
    expect(problems).toEqual([]);
  });

  it("every literal nudge key a component asks for is one the copy file defines", () => {
    const used = new Set<string>();
    for (const file of COMPONENT_FILES) {
      const source = readFileSync(join(REVIEW_DIR, file), "utf8");
      for (const match of source.matchAll(/t\("(sessions\.reviewNudge\.[a-zA-Z0-9_.]+)"/g)) {
        used.add(match[1]);
      }
    }
    expect(used.size).toBeGreaterThan(10);
    expect([...used].filter((key) => !NUDGE_KEYS.includes(key))).toEqual([]);
  });

  it("the plural progress line selects its variant per locale, not the English one", () => {
    expect(translate("ar", "sessions.reviewNudge.progress", { count: 5, reviewed: 2 })).toBe(
      "تقييمات اللاعبين: 2 من 5",
    );
    expect(translate("fr", "sessions.reviewNudge.progress", { count: 1, reviewed: 1 })).toBe(
      "1 sur 1 joueur a donné son avis",
    );
  });

  it("every component uses logical properties only (no physical left or right classes)", () => {
    const physical =
      /(?<![\w-])(pl|pr|ml|mr)-(\[|\d|px)|\btext-(left|right)\b|(?<![\w-])(left|right)-(\[|\d)|\bborder-(l|r)\b/;
    for (const file of COMPONENT_FILES) {
      const source = readFileSync(join(REVIEW_DIR, file), "utf8");
      expect(physical.test(source), file).toBe(false);
    }
  });

  it("NEGATIVE CONTROL: the physical-class guard catches a left padding class", () => {
    const physical = /(?<![\w-])(pl|pr|ml|mr)-(\[|\d|px)|\btext-(left|right)\b/;
    expect(physical.test('<p className="pl-4 text-left">x</p>')).toBe(true);
    expect(physical.test('<p className="ps-4 text-start">x</p>')).toBe(false);
  });

  it("NEGATIVE CONTROL: the motion gate catches an ungated animate, scale and rotate", () => {
    expect(
      ["animate-pulse", "hover:scale-105", "group-hover:rotate-90"].filter(isUngatedMotion),
    ).toHaveLength(3);
    expect(
      ["motion-safe:animate-pulse", "motion-safe:active:scale-[0.96]"].filter(isUngatedMotion),
    ).toEqual([]);
  });
});

describe("RV3 review card visibility (behaviour)", () => {
  afterEach(() => cleanup());
  const base = {
    now: Date.parse("2027-01-01T12:00:00.000Z"),
    startsAt: "2027-01-01T14:30:00.000Z",
    endsAt: "2027-01-01T16:00:00.000Z",
    status: "scheduled",
    clockReady: true,
  };

  it("host before the session ends sees the heads-up for the host", () => {
    expect(
      reviewCardsFor({
        ...base,
        isHost: true,
        membership: null,
        reviewed: false,
        canReview: true,
        reviewUrl: "https://ilwirsports.app/session/x/review",
      }),
    ).toEqual(["heads-up-host"]);
  });

  it("joined player before the end sees the heads-up for the player", () => {
    expect(
      reviewCardsFor({
        ...base,
        isHost: false,
        membership: "joined",
        reviewed: false,
        canReview: true,
        reviewUrl: "https://ilwirsports.app/session/x/review",
      }),
    ).toEqual(["heads-up-player"]);
  });

  it("does not show any card for a cancelled session, even for the host", () => {
    expect(
      reviewCardsFor({
        ...base,
        status: "cancelled",
        clockReady: true,
        isHost: true,
        membership: null,
        reviewed: false,
        canReview: true,
        reviewUrl: "https://ilwirsports.app/session/x/review",
      }),
    ).toEqual([]);
  });

  it("shows no SSR heads-up while the live client clock has not mounted", () => {
    expect(
      reviewCardsFor({
        ...base,
        clockReady: false,
        isHost: true,
        membership: null,
        reviewed: false,
        canReview: true,
        reviewUrl: "https://ilwirsports.app/session/x/review",
      }),
    ).toEqual([]);
  });

  it("shows heads-up for scheduled/live, hides it for completed-without-window and unknown statuses", () => {
    const url = "https://ilwirsports.app/session/x/review";
    const host = {
      ...base,
      clockReady: true,
      isHost: true,
      membership: null,
      reviewed: false,
      canReview: true,
      reviewUrl: url,
    };
    expect(reviewCardsFor(host)).toEqual(["heads-up-host"]);
    expect(reviewCardsFor({ ...host, status: "live" })).toEqual(["heads-up-host"]);
    expect(reviewCardsFor({ ...host, status: "completed" })).toEqual([]);
    expect(reviewCardsFor({ ...host, status: "pending" })).toEqual([]);
  });

  it("never shows an after-session card without an authoritative end_at", () => {
    expect(
      reviewCardsFor({
        ...base,
        now: Date.parse("2027-01-02T10:00:00.000Z"),
        endsAt: null,
        clockReady: true,
        isHost: true,
        membership: null,
        reviewed: false,
        canReview: true,
        reviewUrl: "https://ilwirsports.app/session/x/review",
      }),
    ).toEqual([]);
  });

  it("host after the end (window open) sees the share card, not the heads-up", () => {
    const now = Date.parse("2027-01-02T10:00:00.000Z");
    expect(
      reviewCardsFor({
        ...base,
        now,
        isHost: true,
        membership: null,
        reviewed: false,
        canReview: true,
        reviewUrl: "https://ilwirsports.app/session/x/review",
      }),
    ).toEqual(["host-share"]);
  });

  it("joined non-reviewer after the end sees the player CTA", () => {
    const now = Date.parse("2027-01-02T10:00:00.000Z");
    expect(
      reviewCardsFor({
        ...base,
        now,
        isHost: false,
        membership: "attended",
        reviewed: false,
        canReview: true,
        reviewUrl: "https://ilwirsports.app/session/x/review",
      }),
    ).toEqual(["player-cta"]);
  });

  it("uses inclusive shared-window endpoints at the persisted end and 14-day close", () => {
    const endMs = Date.parse(base.endsAt);
    const closeMs = endMs + 14 * 24 * 60 * 60 * 1000;
    const host = {
      ...base,
      isHost: true,
      membership: null,
      reviewed: false,
      canReview: true,
      reviewUrl: "https://ilwirsports.app/session/x/review",
    };
    expect(reviewCardsFor({ ...host, now: endMs })).toEqual(["host-share"]);
    expect(reviewCardsFor({ ...host, now: closeMs })).toEqual(["host-share"]);
    expect(reviewCardsFor({ ...host, now: closeMs + 1 })).toEqual([]);
  });

  it("does not show a CTA when review state failed to load", () => {
    const now = Date.parse("2027-01-02T10:00:00.000Z");
    expect(
      reviewCardsFor({
        ...base,
        now,
        isHost: false,
        membership: "joined",
        reviewed: false,
        canReview: false,
        reviewUrl: "https://ilwirsports.app/session/x/review",
      }),
    ).toEqual([]);
  });

  it("a player who already reviewed gets no CTA", () => {
    const now = Date.parse("2027-01-02T10:00:00.000Z");
    expect(
      reviewCardsFor({
        ...base,
        now,
        isHost: false,
        membership: "joined",
        reviewed: true,
        canReview: true,
        reviewUrl: "https://ilwirsports.app/session/x/review",
      }),
    ).toEqual([]);
  });

  it("waitlist, guests, non-members and cancelled get no RV3 cards", () => {
    const now = Date.parse("2027-01-02T10:00:00.000Z");
    const url = "https://ilwirsports.app/session/x/review";
    expect(
      reviewCardsFor({
        ...base,
        now,
        isHost: false,
        membership: "waitlist",
        reviewed: false,
        canReview: true,
        reviewUrl: url,
      }),
    ).toEqual([]);
    expect(
      reviewCardsFor({
        ...base,
        now,
        isHost: false,
        membership: "guest",
        reviewed: false,
        canReview: true,
        reviewUrl: url,
      }),
    ).toEqual([]);
    expect(
      reviewCardsFor({
        ...base,
        now,
        isHost: false,
        membership: null,
        reviewed: false,
        canReview: true,
        reviewUrl: url,
      }),
    ).toEqual([]);
    expect(
      reviewCardsFor({
        ...base,
        now,
        status: "cancelled",
        clockReady: true,
        isHost: true,
        membership: null,
        reviewed: false,
        canReview: true,
        reviewUrl: url,
      }),
    ).toEqual([]);
    expect(
      reviewCardsFor({
        ...base,
        isHost: false,
        membership: null,
        reviewed: false,
        canReview: true,
        reviewUrl: url,
      }),
    ).toEqual([]);
  });

  it("the window closes 14 days after the end", () => {
    const after = Date.parse("2027-01-16T17:00:00.000Z");
    expect(
      reviewCardsFor({
        ...base,
        now: after,
        isHost: true,
        membership: null,
        reviewed: false,
        canReview: true,
        reviewUrl: "https://ilwirsports.app/session/x/review",
      }),
    ).toEqual([]);
  });
});
