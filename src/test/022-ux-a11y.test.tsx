/**
 * 022 UX T082 — accessibility pins for the home and session surfaces.
 *
 * Covers Phase D findings D11-F3..F6 (specs/021-…/evidence/phase-d/
 * d11-perf-a11y-seo.md):
 *
 *   F3  `/sessions` — `div[role="list"]` whose children are not listitems,
 *       plus tablist children and 44 px minimum touch targets.
 *   F4  session page & discovery map — Leaflet markers with no accessible name,
 *       and mosque/cluster markers with ≥ 44×44 hit areas.
 *   F5  site-wide — `label-content-name-mismatch` (WCAG 2.5.3): the visible
 *       text is contained in the accessible name.
 *   F6  `/` — an `h3` follows the `h1` with no `h2` between them.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import * as React from "react";
import { fireEvent, waitFor, cleanup } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderInProbe, AXE_TAGS, type AxeScan } from "./support/route-scan";

const root = resolve(__dirname, "..", "..");

/** Source with block and line comments stripped — a doc comment naming the
 *  token an assertion looks for (`<h1>`, `Date.now`) otherwise breaks it. */
function readCode(rel: string): string {
  const src = readFileSync(resolve(root, rel), "utf8");
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/[^\n]*/g, "$1");
}

// ---------------------------------------------------------------------------
// axe helpers
// ---------------------------------------------------------------------------

function violationIds(scan: AxeScan): string[] {
  return scan.violations.map((v) => v.id).sort();
}

/** Rules that only need the DOM. Each must have actually run — a rule sitting
 *  in `incomplete` did not complete and is not a pass. */
const DOM_SAFE_RULES = [
  "aria-required-children",
  "aria-required-attr",
  "aria-valid-attr-value",
  "aria-allowed-attr",
  "aria-allowed-role",
  "aria-command-name",
  "aria-input-field-name",
  "aria-toggle-field-name",
  "button-name",
  "link-name",
  "image-alt",
  "heading-order",
  "list",
  "listitem",
] as const;

/** An axe scan of a tree that rendered nothing would pass. Assert first that
 *  the component under test actually painted what the finding is about. */
function expectPainted(container: Element, selector: string, label: string): void {
  expect(
    container.querySelector(selector),
    `${label}: ${selector} must render before the scan means anything`,
  ).not.toBeNull();
}

// ---------------------------------------------------------------------------
// label-content-name-mismatch, mirrored
// ---------------------------------------------------------------------------

const EMOJI_RE =
  /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE00}-\u{FE0F}\u{1F1E6}-\u{1F1FF}]/gu;
/** Copied from axe-core's getPunctuationRegExp(). */
const PUNCT_RE =
  /[\u2000-\u206F\u2E00-\u2E7F\\'!"#$%&\xa3\xa2\xa5\xa7\u20ac()*+,\-.\/:;<=>?@\[\]^_`{|}~\xb1]/g;

function sanitize(s: string): string {
  return s
    .replace(/\r\n/g, "\n")
    .replace(/\u00A0/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** axe's `curateString`: strip emoji + punctuation, collapse whitespace. */
function curate(s: string): string {
  return sanitize(s.replace(EMOJI_RE, "").replace(PUNCT_RE, "")).toLowerCase();
}

/** axe's `visibleVirtual` without the layout gate: every text node in the
 *  subtree, `<br>` → space. aria-hidden text still counts (axe does not skip
 *  it); Tailwind's `sr-only` does not (axe's `isClipped` excludes it). */
function visibleTextOf(el: Element): string {
  let out = "";
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      out += node.nodeValue ?? "";
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const e = node as Element;
    if (e.tagName === "BR") {
      out += " ";
      return;
    }
    if (typeof e.className === "string" && e.className.split(/\s+/).includes("sr-only")) return;
    for (const child of Array.from(e.childNodes)) walk(child);
  };
  walk(el);
  return sanitize(out);
}

/** axe's `isHumanInterpretable` gate — single non-digit characters and purely
 *  symbolic strings are not comparable, so the rule bails out on them. */
function humanInterpretable(s: string): boolean {
  const curated = curate(s);
  if (!curated) return false;
  if (curated.length === 1 && /\D/.test(curated)) return false;
  if (curated === "aa" || curated === "abc") return false;
  return true;
}

/**
 * Re-implementation of axe-core's `label-content-name-mismatch`: for every
 * widget element that has an explicit label and visible text, the curated
 * visible text must be contained in the curated accessible name.
 */
function labelMismatches(container: Element): Array<{ html: string; visible: string; name: string }> {
  const bad: Array<{ html: string; visible: string; name: string }> = [];
  const nodes = container.querySelectorAll<HTMLElement>(
    'a[href], button, [role="link"], [role="button"]',
  );
  for (const el of Array.from(nodes)) {
    const name = el.getAttribute("aria-label");
    if (!name || !sanitize(name)) continue;
    const visible = visibleTextOf(el);
    if (!visible) continue;
    if (!humanInterpretable(name) || !humanInterpretable(visible)) continue;
    if (!curate(name).includes(curate(visible))) {
      bad.push({ html: el.outerHTML.slice(0, 160), visible, name });
    }
  }
  return bad;
}

// ---------------------------------------------------------------------------
// Component table — renderable surfaces, with the guard that proves the render
// was not empty
// ---------------------------------------------------------------------------

const CHIP_INPUT = {
  sport: "futsal",
  visibility: "public",
  access: "open",
  play_format: "5v5",
  status: "scheduled",
  payment_mode: "free",
  venue_type: "outdoor",
};

describe("022 UX T082 — accessibility pins", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  // -------------------------------------------------------------------------
  // 1. axe over the renderable surfaces
  // -------------------------------------------------------------------------

  it("scans the renderable home surfaces with axe and finds no DOM-safe violation", async () => {
    const { GlobalProofTiles } = await import("@/components/home/GlobalProofTiles");
    const { HomeIntro } = await import("@/components/home/HomeIntro");
    const { HomeDiscoveryActions } = await import("@/components/root/HomeDiscoveryActions");
    const { HomeLeaderboardCard } = await import("@/components/home/HomeLeaderboardCard");
    const { HomeCompeteCard } = await import("@/components/home/HomeCompeteCard");
    const { SessionChips } = await import("@/components/sessions/SessionChips");

    const cases: Array<{ name: string; guard: string; ui: React.ReactElement }> = [
      {
        name: "GlobalProofTiles",
        guard: '[data-testid^="stat-value-"]',
        ui: <GlobalProofTiles sessions={114} clubs={57} mvps={12} />,
      },
      { name: "HomeIntro", guard: "h1, h2, h3", ui: <HomeIntro /> },
      { name: "HomeDiscoveryActions", guard: 'a[href="/discover"]', ui: <HomeDiscoveryActions /> },
      { name: "HomeLeaderboardCard", guard: "a, button", ui: <HomeLeaderboardCard /> },
      { name: "HomeCompeteCard", guard: "a", ui: <HomeCompeteCard /> },
      {
        name: "SessionChips",
        guard: '[role="list"] [role="listitem"]',
        ui: <SessionChips input={CHIP_INPUT} />,
      },
    ];

    const failures: string[] = [];
    for (const c of cases) {
      const { rendered } = await renderInProbe(c.ui);
      expectPainted(rendered.container, c.guard, c.name);

      const mismatches = labelMismatches(rendered.container);
      if (mismatches.length) {
        failures.push(
          `${c.name}: label-content-name ${JSON.stringify(
            mismatches.map((m) => [m.visible, m.name]),
          )}`,
        );
      }

      const axe = (await import("axe-core")).default;
      const result = await axe.run(rendered.container, {
        runOnly: { type: "tag", values: [...AXE_TAGS] },
      });
      const ids = violationIds(result);
      const incomplete = result.incomplete.map((i) => i.id);
      for (const rule of DOM_SAFE_RULES) {
        if (ids.includes(rule)) failures.push(`${c.name}: ${rule} violated`);
        if (incomplete.includes(rule)) failures.push(`${c.name}: ${rule} did not complete`);
      }
      if (ids.length) failures.push(`${c.name}: violations ${JSON.stringify(ids)}`);
      cleanup();
    }
    expect(failures).toEqual([]);
  }, 180000);

  // -------------------------------------------------------------------------
  // 2. VenueMapPicker — driven so the listbox actually renders
  // -------------------------------------------------------------------------

  it("scans VenueMapPicker's suggestion listbox with suggestions loaded", async () => {
    const { VenueMapPicker } = await import("@/components/sessions/VenueMapPicker");
    const fetchMock = vi.fn(async () => ({
      json: async () => [
        {
          place_id: "1",
          lat: "3.139",
          lon: "101.6869",
          display_name: "Stadium Nasional, Bukit Jalil, Kuala Lumpur",
        },
        {
          place_id: "2",
          lat: "3.1000",
          lon: "101.7000",
          display_name: "Padang Merbok, Kuala Lumpur",
        },
      ],
    }));
    vi.stubGlobal("fetch", fetchMock);

    const { rendered } = await renderInProbe(
      <VenueMapPicker value={{ lat: null, lng: null }} onChange={() => {}} />,
    );
    const input = rendered.container.querySelector("input");
    expect(input, "the venue search input must render").not.toBeNull();

    fireEvent.change(input!, { target: { value: "stadium" } });
    await waitFor(
      () => {
        const listbox = rendered.container.querySelector('[role="listbox"]');
        expect(listbox, "the listbox only renders with suggestions").not.toBeNull();
      },
      { timeout: 4000 },
    );

    const options = rendered.container.querySelectorAll('[role="option"]');
    expect(options.length).toBeGreaterThan(0);
    for (const opt of Array.from(options)) {
      expect(opt.textContent?.trim() ?? "", "each option needs visible text").not.toBe("");
    }

    const axe = (await import("axe-core")).default;
    const result = await axe.run(rendered.container, {
      runOnly: { type: "tag", values: [...AXE_TAGS] },
    });
    expect(violationIds(result)).toEqual([]);
    expect(labelMismatches(rendered.container)).toEqual([]);
  }, 120000);

  // -------------------------------------------------------------------------
  // 3. D11-F3 — the chips list is a real list and /sessions sub-tabs are ≥ 44px
  // -------------------------------------------------------------------------

  it("D11-F3: every child of the session-chips role=list is a role=listitem and /sessions sub-tabs are 44px", async () => {
    const { SessionChips } = await import("@/components/sessions/SessionChips");
    const { rendered } = await renderInProbe(<SessionChips input={CHIP_INPUT} />);
    const list = rendered.container.querySelector('[role="list"]');
    expect(list, "the chips wrapper must render as a list").not.toBeNull();

    const kids = Array.from(list!.children);
    expect(kids.length, "the list must not be empty").toBeGreaterThan(0);
    for (const kid of kids) {
      expect(
        kid.getAttribute("role"),
        `child <${kid.tagName.toLowerCase()} class="${kid.className}"> of role=list must be a listitem`,
      ).toBe("listitem");
    }

    const axe = (await import("axe-core")).default;
    const result = await axe.run(rendered.container, {
      runOnly: { type: "rule", values: ["aria-required-children"] },
    });
    expect(result.violations.map((v) => v.id)).not.toContain("aria-required-children");
    expect(result.incomplete.map((i) => i.id)).not.toContain("aria-required-children");

    const code = readCode("src/components/sessions/SessionChips.tsx");
    expect(code).toContain('role="list"');
    expect(code).toContain('role="listitem"');

    const sessionsRoute = readCode("src/routes/_tabs.sessions.tsx");
    const subTabSection = sessionsRoute.slice(
      sessionsRoute.indexOf("MINE_SUBS.map"),
      sessionsRoute.indexOf("MINE_SUBS.map") + 900,
    );
    expect(subTabSection).toContain('role="tab"');
    expect(subTabSection).toContain("min-h-[44px]");
    expect(subTabSection).not.toContain("min-h-[36px]");
  }, 120000);

  // -------------------------------------------------------------------------
  // 4. D11-F4 — the Leaflet markers carry accessible names
  // -------------------------------------------------------------------------

  it("D11-F4: both PremiumSessionMap and sessions.map.tsx markers are named images with a usable target", () => {
    const code = readCode("src/components/sessions/PremiumSessionMap.tsx");

    const marker = code.match(/function pulseIconHTML\([\s\S]*?\n\}/);
    expect(marker, "pulseIconHTML must still exist").not.toBeNull();
    const markerHtml = marker![0];
    expect(markerHtml).toContain('role="img"');
    expect(markerHtml).toMatch(/aria-label="/);
    expect(markerHtml).toMatch(/aria-label="\$\{/);
    expect(markerHtml).toMatch(/title/);

    const mosque = code.match(/const icon = L\.divIcon\(\{[\s\S]*?iconAnchor: \[24, 24\],?\s*\}\);/);
    expect(mosque, "the mosque divIcon must still exist").not.toBeNull();
    const mosqueHtml = mosque![0];
    expect(mosqueHtml).toContain('role="img"');
    expect(mosqueHtml).toMatch(/aria-label="/);
    expect(mosqueHtml).toMatch(/iconSize: \[(\d+), (\d+)\]/);
    const [, mw, mh] = mosqueHtml.match(/iconSize: \[(\d+), (\d+)\]/)!;
    expect(Number(mw), "mosque marker hit-area width").toBeGreaterThanOrEqual(44);
    expect(Number(mh), "mosque marker hit-area height").toBeGreaterThanOrEqual(44);
    expect(mosqueHtml).toContain("width:28px;height:28px");
    expect(code).toMatch(/iconSize: \[56, 56\]/);

    const discoveryMap = readCode("src/routes/sessions.map.tsx");
    expect(discoveryMap).toContain('aria-label="${count} nearby sessions"');
    expect(discoveryMap).toContain('aria-label="${safeTitle}"');
    expect(discoveryMap).toContain("iconSize: [44, 44]");
  });

  // -------------------------------------------------------------------------
  // 5. D11-F5 — the accessible name contains the visible text
  // -------------------------------------------------------------------------

  it("D11-F5: GlobalProofTiles takes its name from its own content, in every locale", async () => {
    const { GlobalProofTiles } = await import("@/components/home/GlobalProofTiles");
    const { LOCALES } = await import("@/lib/i18n");
    const failures: string[] = [];
    for (const locale of LOCALES) {
      const { rendered } = await renderInProbe(
        <GlobalProofTiles sessions={114} clubs={57} mvps={12} />,
        locale,
      );
      const tiles = rendered.container.querySelectorAll("a[aria-busy], a[data-testid^='stat-tile-']");
      expect(tiles.length, `[${locale}] three tiles`).toBe(3);
      for (const tile of Array.from(tiles)) {
        expect(
          tile.hasAttribute("aria-label"),
          `[${locale}] a tile carries an aria-label — the name must come from the content`,
        ).toBe(false);
        const visible = visibleTextOf(tile);
        expect(visible.length, `[${locale}] the tile must have visible text`).toBeGreaterThan(0);
        expect(curate(visible)).not.toBe("");
      }
      cleanup();
    }
    expect(failures).toEqual([]);

    const code = readCode("src/components/home/GlobalProofTiles.tsx");
    expect(code).not.toContain("home.proof.aria");
    expect(code).not.toContain("home.proof.loading");
    expect(code).toContain("aria-busy={isPending || undefined}");
  }, 180000);

  it("D11-F5: RegionPicker's chip name starts with the visible country code", async () => {
    vi.doMock("@/lib/region-context", () => ({
      useRegionContext: () => ({
        region: {
          country: "US",
          countryName: "United States",
          city: null,
          currency: "USD",
          source: "ip",
          confidence: "medium",
        },
        setRegion: () => {},
        manualOverride: false,
      }),
    }));
    const { RegionPicker } = await import("@/components/location/RegionPicker");
    const { rendered } = await renderInProbe(<RegionPicker />);
    const chip = rendered.container.querySelector("button[aria-label]");
    expect(chip, "the region chip must render").not.toBeNull();
    const visible = visibleTextOf(chip!);
    expect(visible, "the chip shows the country code").toContain("US");
    const name = chip!.getAttribute("aria-label")!;
    expect(curate(name), `visible="${visible}" name="${name}"`).toContain(curate(visible));
    expect(labelMismatches(rendered.container)).toEqual([]);
    vi.doUnmock("@/lib/region-context");
  }, 120000);

  it("D11-F5: the /discover CTA name contains its visible label (source pin)", () => {
    const code = readCode("src/components/root/HomeDiscoveryActions.tsx");
    const link = code.match(/<Link\s+to="\/discover"[\s\S]*?<\/Link>/);
    expect(link, "the /discover link must still exist").not.toBeNull();
    const linkHtml = link![0];
    expect(linkHtml).toContain('to="/discover"');
    expect(linkHtml).toMatch(/aria-label=\{`?\$\{t\("home\.discover\.label"\)\}/);
    expect(linkHtml).toContain('t("home.discover.label")');
  });

  it("D11-F5: the session-card CTA name contains its visible CTA text (source pin)", () => {
    const code = readCode("src/components/cards/PremiumSessionCard.tsx");
    const at = code.indexOf('t("sessions.card.join")');
    expect(at, "the CTA must still name its visible state word").toBeGreaterThan(-1);
    const label = code.slice(Math.max(0, at - 500), at + 700);
    expect(label).toContain('t("sessions.card.join")');
    expect(label).toContain('t("sessions.card.tapViewJoin")');
    expect(label).toContain('t("sessions.card.addWaitlist")');
    expect(label).toContain('t("sessions.card.sendRequest")');
    expect(label).toContain("s.title");
    expect(code).not.toContain("sessions.card.viewJoinAria");
    expect(code).not.toContain("sessions.card.requestJoinAria");
    expect(code).not.toContain("sessions.card.joinWaitlistAria");
  });

  // -------------------------------------------------------------------------
  // 6. D11-F6 — heading order on /
  // -------------------------------------------------------------------------

  it("D11-F6: HomeCompeteCard is an h2, so nothing skips a level after the hero h1", async () => {
    const { HomeCompeteCard } = await import("@/components/home/HomeCompeteCard");

    const code = readCode("src/components/home/HomeCompeteCard.tsx");
    expect(code).toContain("<h2");
    expect(code).not.toContain("<h3");

    const { rendered } = await renderInProbe(
      <div>
        <h1>ILWIR Sports</h1>
        <HomeCompeteCard />
      </div>,
    );
    const axe = (await import("axe-core")).default;
    const result = await axe.run(rendered.container, {
      runOnly: { type: "rule", values: ["heading-order"] },
    });
    expect(result.violations.map((v) => v.id)).not.toContain("heading-order");
    expect(result.incomplete.map((i) => i.id)).not.toContain("heading-order");

    const headings = Array.from(rendered.container.querySelectorAll("h1,h2,h3,h4,h5,h6"));
    expect(headings.map((h) => h.tagName)).toEqual(["H1", "H2"]);
  }, 120000);

  it("D11-F6: the peer home rails also use h2 (source pin)", () => {
    for (const rel of [
      "src/components/home/HomeTopMoversRail.tsx",
      "src/components/home/StackedDiscoveryRail.tsx",
      "src/components/home/StackedAiRecommendedRail.tsx",
    ]) {
      const code = readCode(rel);
      expect(code, `${rel} must carry an h2`).toMatch(/<h2[\s>]/);
    }
  });

  // -------------------------------------------------------------------------
  // 7. What this test deliberately does not claim
  // -------------------------------------------------------------------------

  it("records the limits: CLS, LCP and axe target-size are browser measurements", () => {
    const lane = readFileSync(resolve(root, "specs/022-launch-exit-control-and-growth/lanes/ux.md"), "utf8");
    expect(lane).toContain("Phase D");
  });
});
