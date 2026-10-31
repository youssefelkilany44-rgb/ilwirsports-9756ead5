// @vitest-environment happy-dom
/**
 * 027 T040 (US6): the session and worship surfaces behave honestly at phone size.
 *
 * Focused on the claims a player can check: directions leave the app frame, Matchday collapses
 * without hiding its children from the DOM, the Qibla surface closes cleanly and asks for a real
 * location instead of inventing one, share links carry the canonical session URL, and every
 * profile quick link has a destination. No MOVE implementation and no worship/location fact is
 * invented here.
 *
 * Rendered DOM in happy-dom. Layout at 375px and reduced motion are measured in T045.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";

vi.mock("@/lib/i18n", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/i18n")>();
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string, values?: Record<string, string | number>) =>
        actual.translate("en", key, values),
      locale: "en",
      dir: "ltr",
    }),
  };
});

import {
  buildVenueDirectionsUrl,
  buildVenueNavigationLinks,
  externalNavigationLinks,
  venueDirectionsAnchorProps,
} from "@/lib/venue-directions";
import { MatchdayInfo } from "@/components/sessions/MatchdayInfo";
import { QiblaFullScreen } from "@/components/deen/QiblaFullScreen";
import { QiblaCompass } from "@/components/deen/QiblaCompass";
import { whatsappShareUrl } from "@/lib/external-open";
import { buildSessionShareUrl } from "@/lib/routes";

afterEach(cleanup);

describe("directions leave the app frame", () => {
  it("uses the Google Maps universal directions link from coordinates", () => {
    expect(buildVenueDirectionsUrl({ latitude: 3.139, longitude: 101.6869 })).toBe(
      "https://www.google.com/maps/dir/?api=1&destination=3.139%2C101.6869&travelmode=driving",
    );
  });

  it("carries the walking travel mode", () => {
    expect(
      buildVenueDirectionsUrl({ latitude: 3.139, longitude: 101.6869, travelMode: "walking" }),
    ).toContain("travelmode=walking");
  });

  it("falls back to a search only when an address or place id exists", () => {
    expect(buildVenueDirectionsUrl({ formattedAddress: "Jalan Ampang, Kuala Lumpur" })).toBe(
      "https://www.google.com/maps/search/?api=1&query=Jalan%20Ampang%2C%20Kuala%20Lumpur",
    );
    expect(buildVenueDirectionsUrl({ placeId: "ChIJ123" })).toContain("query=ChIJ123");
    expect(buildVenueDirectionsUrl({})).toBeNull();
  });

  it("returns nothing for unusable coordinates instead of a broken link", () => {
    for (const input of [
      { latitude: Number.NaN, longitude: 101.6 },
      { latitude: 91, longitude: 101.6 },
      { latitude: 3.1, longitude: 181 },
      { latitude: null, longitude: null },
    ]) {
      expect(buildVenueDirectionsUrl(input)).toBeNull();
      expect(buildVenueNavigationLinks(input)).toBeNull();
    }
  });

  it("offers Waze alongside Google for the same pair", () => {
    const links = externalNavigationLinks({ lat: 3.139, lng: 101.6869 });
    expect(links?.google).toContain("google.com/maps/dir/");
    expect(links?.waze).toBe("https://waze.com/ul?ll=3.139%2C101.6869&navigate=yes&zoom=17");
  });

  it("anchor props open a new tab with noopener and a named destination", () => {
    const props = venueDirectionsAnchorProps({
      latitude: 3.139,
      longitude: 101.6869,
      venueName: "Seri Riana Court",
    });
    expect(props).toMatchObject({ target: "_blank", rel: "noopener noreferrer" });
    expect(props?.["aria-label"]).toContain("Seri Riana Court");
  });

  it("never builds an OpenStreetMap directions URL", () => {
    const source = fs.readFileSync(path.resolve(__dirname, "../lib/venue-directions.ts"), "utf8");
    // The history comment names OpenStreetMap on purpose; no host or path may use it.
    expect(source).not.toContain("openstreetmap.org");
    expect(buildVenueDirectionsUrl({ latitude: 3.139, longitude: 101.6869 })).not.toContain(
      "openstreetmap",
    );
  });
});

describe("Matchday disclosure", () => {
  it("starts collapsed, keeps its children mounted, and marks the panel inert", () => {
    render(
      <MatchdayInfo>
        <p>Weather and Qibla live here</p>
      </MatchdayInfo>,
    );
    const toggle = screen.getByRole("button", { name: /matchday/i });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    const panel = document.getElementById(toggle.getAttribute("aria-controls") as string);
    expect(panel).not.toBeNull();
    expect(panel).toHaveAttribute("data-state", "closed");
    expect(panel).toHaveAttribute("inert");
    // Mounted even when collapsed, so in-page anchors and their data keep working.
    expect(screen.getByText("Weather and Qibla live here")).toBeInTheDocument();
  });

  it("expands on tap and removes inert", () => {
    render(
      <MatchdayInfo>
        <p>Weather and Qibla live here</p>
      </MatchdayInfo>,
    );
    const toggle = screen.getByRole("button", { name: /matchday/i });
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    const panel = document.getElementById(toggle.getAttribute("aria-controls") as string);
    expect(panel).toHaveAttribute("data-state", "open");
    expect(panel).not.toHaveAttribute("inert");
  });

  it("opens itself when the URL points at the in-page map anchor", () => {
    window.location.hash = "#session-map";
    render(
      <MatchdayInfo>
        <p>Map</p>
      </MatchdayInfo>,
    );
    expect(screen.getByRole("button", { name: /matchday/i })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    window.location.hash = "";
  });
});

describe("Qibla surface", () => {
  beforeEach(() => {
    document.body.style.overflow = "";
  });

  it("renders a modal dialog only while open, locks scroll, and closes on Escape", () => {
    const onClose = vi.fn();
    const { rerender } = render(
      <QiblaFullScreen open={false} onClose={onClose} coords={null} onRequestLocation={vi.fn()} />,
    );
    expect(screen.queryByRole("dialog")).toBeNull();

    rerender(<QiblaFullScreen open onClose={onClose} coords={null} onRequestLocation={vi.fn()} />);
    expect(screen.getByRole("dialog")).toHaveAttribute("aria-modal", "true");
    expect(document.body.style.overflow).toBe("hidden");

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("restores body scroll when it closes", () => {
    const { rerender } = render(
      <QiblaFullScreen open onClose={vi.fn()} coords={null} onRequestLocation={vi.fn()} />,
    );
    expect(document.body.style.overflow).toBe("hidden");
    rerender(
      <QiblaFullScreen open={false} onClose={vi.fn()} coords={null} onRequestLocation={vi.fn()} />,
    );
    expect(document.body.style.overflow).toBe("");
  });

  it("asks for a real location instead of inventing a bearing", () => {
    const onRequestLocation = vi.fn();
    render(<QiblaCompass coords={null} onRequestLocation={onRequestLocation} />);
    expect(screen.queryByText(/°/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /use my location/i }));
    expect(onRequestLocation).toHaveBeenCalledTimes(1);
  });

  it("states the bearing in whole degrees once a location exists", () => {
    render(<QiblaCompass coords={{ lat: 3.139, lng: 101.6869 }} onRequestLocation={vi.fn()} />);
    // The bearing is exposed as a whole-degree label, never a long float.
    const bearing = screen.getByLabelText(/qibla \d+°/i);
    expect(bearing).toBeInTheDocument();
    expect(bearing.getAttribute("aria-label")).toMatch(/\d+°/);
  });
});

describe("share links stay canonical", () => {
  it("a public session shares its slug, a gated one its invite code", () => {
    expect(
      buildSessionShareUrl({ id: "s1", slug: "futsal-night", visibility: "public" }),
    ).toContain("/join/futsal-night");
    expect(
      buildSessionShareUrl({
        id: "s1",
        slug: "futsal-night",
        visibility: "private",
        inviteCode: "A7K9QX",
      }),
    ).toContain("/invite/A7K9QX");
    expect(buildSessionShareUrl({ id: "s1", slug: null, visibility: "public" })).toContain("s1");
  });

  it("encodes the share text and keeps the session URL readable inside it", () => {
    const url = "https://ilwirsports.app/join/futsal-night?r=abc123";
    const href = whatsappShareUrl(`Join us: ${url}`);
    // Native app hand-off first; the fallback is what the helper launches on a desktop browser.
    expect(href.startsWith("whatsapp://send?text=") || href.startsWith("https://wa.me/")).toBe(
      true,
    );
    expect(href).toContain(encodeURIComponent(url));
  });

  it("the player share sheet builds its link from the shared canonical helper", () => {
    const source = fs.readFileSync(
      path.resolve(__dirname, "../components/sessions/PlayerShareSheet.tsx"),
      "utf8",
    );
    expect(source).toContain("buildSessionShareUrl(");
    expect(source).not.toContain("location.href =");
    expect(source).not.toContain('"?invite="');
  });
});

describe("profile quick links all go somewhere", () => {
  const source = fs.readFileSync(path.resolve(__dirname, "../routes/_tabs.profile.tsx"), "utf8");

  it("has no quick-link row without a destination", () => {
    // A comment records the old `to: null` bug; the code must not contain the value.
    expect(source).not.toMatch(/to:\s*null\s*[,}]/);
  });

  it("keeps Settings, orders, rewards, history, gallery, membership and help reachable", () => {
    for (const route of [
      '"/settings"',
      '"/orders"',
      '"/rewards"',
      '"/sessions/mine"',
      '"/gallery"',
      '"/membership"',
      '"/settings/support"',
    ]) {
      expect(source).toContain(`to: ${route} as const`);
    }
  });
});
