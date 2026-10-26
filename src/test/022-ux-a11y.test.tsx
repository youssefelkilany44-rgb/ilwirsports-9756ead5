/**
 * 022 UX T082 — accessibility pins for the home and session surfaces.
 *
 * Covers Phase D findings D11-F3..F6 (specs/021-…/evidence/phase-d/
 * d11-perf-a11y-seo.md):
 *
 *   F3  `/sessions` — `div[role="list"]` whose children are not listitems.
 *   F4  session page — Leaflet markers with no accessible name, and mosque
 *       markers whose tap target is 28×28 with 4–13 px of safe space.
 *   F5  site-wide — `label-content-name-mismatch` (WCAG 2.5.3): the visible
 *       text is not contained in the accessible name.
 *   F6  `/` — an `h3` follows the `h1` with no `h2` between them.
 *
 * Two things about the instrument, because they change what a pass means:
 *
 * 1. `axe-core` IS available — it is the engine under the already-declared
 *    `@axe-core/playwright` devDependency, so nothing is added to package.json.
 *    It runs over a real (memory-router) render via `./support/route-scan`.
 *
 * 2. `label-content-name-mismatch` cannot be asked of axe here. axe gates the
 *    rule on `_isVisibleOnScreen`, which needs a real layout; under happy-dom
 *    every element has a 0×0 rect, so the rule is reported `inapplicable` — it
 *    matches zero nodes and a clean run proves nothing. `labelMismatches()`
 *    below therefore re-implements that one rule's comparison, copied from
 *    `node_modules/axe-core/axe.js@4.12.1` (visible subtree text → curate →
 *    lowercase → must be contained in the curated accessible name). The
 *    curation is deliberately identical: strip emoji/non-BMP/punctuation,
 *    collapse whitespace. Anything that passes this mirror also passes the
 *    browser run.
 *
 * A scan over an empty render proves nothing either, so every axe case carries
 * a `guard` selector that must be present first — `VenueMapPicker`'s
 * `role="listbox"` only exists once suggestions have loaded, and an empty scan
 * of it would silently "pass".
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

function expectCleanScan(scan: AxeScan, label: string): void {
  expect(violationIds(scan), `${label}: axe violations`).toEqual([]);
  const incomplete = scan.incomplete.map((i) => i.id);
  for (const rule of DOM_SAFE_RULES) {
    expect(incomplete, `${label}: ${rule} did not complete`).not.toContain(rule);
  }
}

/** An axe scan of a tree that rendered nothing would pass. Assert first that
 *  the component under test actually painted what the finding is about. */
function expectPainted(container: Element, selector: string, label: string): void {
  expect(
    container.querySelector(selector),
    `${label}: ${selector} must render before the scan means anything`,
  ).not.toBeNull();
}

// ---------------------------------------------------------------------------
// label-content-name-mismatch, mirrored (see the header comment)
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
 *
 * axe restricts the rule to widget roles that take their name from content
 * (link, button, …), so that is the scope here too.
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
    const { HomeLeaderboardCard } = await import("@/components/home/HomeLeaderboardCard");
    const { HomeCompeteCard } = await import("@/components/home/HomeCompeteCard");
    const { SessionChips } = await import("@/components/sessions/SessionChips");

    // HomeTopMoversRail is deliberately absent: it returns null without an
    // authenticated user, so a scan of it here would be a scan of nothing —
    // exactly the vacuous pass this table's guards exist to prevent.
    const cases: Array<{ name: string; guard: string; ui: React.ReactElement }> = [
      {
        name: "GlobalProofTiles",
        guard: '[data-testid^="stat-value-"]',
        ui: <GlobalProofTiles sessions={114} clubs={57} mvps={12} />,
      },
      { name: "HomeIntro", guard: "h1, h2, h3", ui: <HomeIntro /> },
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
      // Non-empty-render guard, before either instrument runs.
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

    // Non-empty-render guard: the scan must cover real options, not an
    // empty dropdown that would pass for the wrong reason.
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
  // 3. D11-F3 — the Sessions tab and chip lists
  // -------------------------------------------------------------------------

  it("D11-F3: the Sessions tab uses its named virtual list and its chip list has valid semantics", async () => {
    const tabCode = readCode("src/routes/_tabs.sessions.tsx");
    expect(tabCode).toMatch(
      /data-testid="sessions-mode-tabs"[\s\S]*?role="tablist"[\s\S]*?aria-label=\{t\("sessions\.title"\)\}/,
    );
    expect(tabCode).toMatch(/role="tab"[\s\S]*?aria-selected=/);
    expect(tabCode).toMatch(/<SessionsList\s+list=\{displayList\}/);
    const listSource = tabCode.match(/function SessionsList\([\s\S]*?\nfunction HistoryTruncatedBanner/);
    expect(listSource, "the active Sessions tab must render its virtualized list").not.toBeNull();
    expect(listSource![0]).toContain("<SessionRow");
    expect(listSource![0]).toContain('aria-label={t("sessions.results.aria", { count: list.length })}');
    // The virtualized rows are not ARIA listitems, so the containing section must not claim list semantics.
    expect(listSource![0]).not.toMatch(/role=["']list["']/);

    const { SessionChips } = await import("@/components/sessions/SessionChips");
    const { rendered } = await renderInProbe(<SessionChips input={CHIP_INPUT} />);
    const list = rendered.container.querySelector('[role="list"]');
    expect(list, "the session card chips must render as a list").not.toBeNull();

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
  }, 120000);
  // -------------------------------------------------------------------------
  // 4. D11-F4 — the Leaflet markers carry accessible names
  // -------------------------------------------------------------------------

  it("D11-F4: both PremiumSessionMap markers are named images with a usable target", () => {
    const code = readCode("src/components/sessions/PremiumSessionMap.tsx");

    // The session marker. Leaflet's divIcon HTML is a string built inside a
    // useEffect that cannot run under happy-dom (no layout, no tiles), so this
    // is a source pin — but it pins the exact markup Leaflet will inject.
    const marker = code.match(/function pulseIconHTML\([\s\S]*?\n\}/);
    expect(marker, "pulseIconHTML must still exist").not.toBeNull();
    const markerHtml = marker![0];
    expect(markerHtml).toContain('role="img"');
    expect(markerHtml).toMatch(/aria-label="/);
    // The name must come from the session, not a constant.
    expect(markerHtml).toMatch(/aria-label="\$\{/);
    expect(markerHtml).toMatch(/title/);

    // The mosque markers: same treatment, and they must be big enough to tap.
    const mosque = code.match(/const icon = L\.divIcon\(\{[\s\S]*?iconAnchor: \[24, 24\],?\s*\}\);/);
    expect(mosque, "the mosque divIcon must still exist").not.toBeNull();
    const mosqueHtml = mosque![0];
    expect(mosqueHtml).toContain('role="img"');
    expect(mosqueHtml).toMatch(/aria-label="/);
    expect(mosqueHtml).toMatch(/iconSize: \[(\d+), (\d+)\]/);
    const [, mw, mh] = mosqueHtml.match(/iconSize: \[(\d+), (\d+)\]/)!;
    expect(Number(mw), "mosque marker hit-area width").toBeGreaterThanOrEqual(44);
    expect(Number(mh), "mosque marker hit-area height").toBeGreaterThanOrEqual(44);
    // The visible dot stays 28px — the target grew, the design did not.
    expect(mosqueHtml).toContain("width:28px;height:28px");

    // The session marker is already 56×56.
    expect(code).toMatch(/iconSize: \[56, 56\]/);
  });

  // -------------------------------------------------------------------------
  // SB-22 — active tab cleanup and /sessions/map marker pins
  // -------------------------------------------------------------------------

  it("SB-22: the active Sessions tab has no disconnected in-tab map state", () => {
    const code = readCode("src/routes/_tabs.sessions.tsx");
    expect(code).not.toContain("SessionMapView");
    expect(code).not.toContain("deriveMapMarkers");
    expect(code).not.toMatch(/const\s+\[\s*showMap\s*,\s*setShowMap\s*\]\s*=\s*useState/);
    expect(code).not.toMatch(/\bsetShowMap\b/);
    expect(code).not.toMatch(/const\s+mapMarkers\s*=/);
    expect(code).toContain("showMap: false");
  });

  it("SB-05: the Sessions tab restores scroll by session id and keeps the create FAB list-independent", () => {
    const code = readCode("src/routes/_tabs.sessions.tsx");
    expect(code).toContain('from "@/lib/sessions-scroll-anchor"');
    expect(code).toMatch(/captureScrollAnchorId\(rows, top\)/);
    expect(code).toMatch(/findScrollAnchorIndex\(/);
    expect(code).toMatch(/rowVirtualizer\.scrollToIndex\(index/);
    expect(code).not.toMatch(/<SessionsCreateFab[^>]*hidden=\{[^}]*(displayList|list)\.length/);
  });

  it("SB-22: /sessions/map markers keep names and 44px hit targets", async () => {
    const code = readCode("src/routes/sessions.map.tsx");
    expect(code).toMatch(/<DarkLeafletMap\b/);
    expect(code).toMatch(
      /const safeTitle = escapeAttr\(m\.title \|\| "Session"\);[\s\S]*?iconSize: \[44, 44\],[\s\S]*?html: `<div role="img" aria-label="\$\{safeTitle\}"[^`]*width:44px;height:44px;/,
    );
    expect(code).toMatch(
      /const hitSize = Math\.max\(44, size\);[\s\S]*?html: `<div role="img" aria-label="\$\{count\} nearby sessions" style="display:grid;place-items:center;width:\$\{hitSize\}px;height:\$\{hitSize\}px;">[\s\S]*?iconSize: \[hitSize, hitSize\]/,
    );

    // Leaflet inserts these source templates through innerHTML, so render the extracted
    // markup in happy-dom to pin both the HTML attributes and the source-side values.
    const sessionTemplate = code.match(/html: (`<div role="img" aria-label="\$\{safeTitle\}"[\s\S]*?<\/div>`)/);
    expect(sessionTemplate, "the session marker HTML template must exist").not.toBeNull();
    const sessionHtml = sessionTemplate![1]
      .replace("${safeTitle}", "Friendly match")
      .replace("${dotSize}", "20")
      .replace("${tone.fill}", "#34d399")
      .replace("${tone.ring}", "#ffffff");

    const clusterTemplate = code.match(
      /html: (`<div role="img" aria-label="\$\{count\} nearby sessions"[\s\S]*?<\/div><\/div>`)/,
    );
    expect(clusterTemplate, "the cluster marker HTML template must exist").not.toBeNull();
    const clusterHtml = clusterTemplate![1]
      .replaceAll("${count}", "44")
      .replaceAll("${hitSize}", "44")
      .replace("${size >= 44 ? 13 : 12}", "13");

    const { rendered } = await renderInProbe(
      <div dangerouslySetInnerHTML={{ __html: `${sessionHtml}${clusterHtml}` }} />,
    );
    const markers = rendered.container.querySelectorAll<HTMLElement>('[role="img"]');
    expect(markers).toHaveLength(2);
    expect(markers[0].getAttribute("aria-label")).toBe("Friendly match");
    expect(markers[0].style.width).toBe("44px");
    expect(markers[0].style.height).toBe("44px");
    expect(markers[1].getAttribute("aria-label")).toBe("44 nearby sessions");
    expect(markers[1].style.width).toBe("44px");
    expect(markers[1].style.height).toBe("44px");
    cleanup();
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
        // No aria-label: the accessible name IS the visible text, so the rule
        // cannot fire and there is nothing to keep in sync across locales.
        expect(
          tile.hasAttribute("aria-label"),
          `[${locale}] a tile carries an aria-label — the name must come from the content`,
        ).toBe(false);
        const visible = visibleTextOf(tile);
        expect(visible.length, `[${locale}] the tile must have visible text`).toBeGreaterThan(0);
        // …and the content-derived name is non-empty, so link-name still passes.
        expect(curate(visible)).not.toBe("");
      }
      cleanup();
    }
    expect(failures).toEqual([]);

    // Source pin: the removed templates must not come back.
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
    // The home route cannot render here — it calls server functions that need a
    // real deployment — so the link is pinned at the source instead.
    const code = readCode("src/routes/_tabs.index.tsx");
    const link = code.match(/<Link\s+to="\/discover"[\s\S]*?<\/Link>/);
    expect(link, "the /discover link must still exist").not.toBeNull();
    const linkHtml = link![0];
    expect(linkHtml).toContain('to="/discover"');
    // The name must be built from the visible label, not only the description.
    expect(linkHtml).toMatch(/aria-label=\{`?\$\{t\("home\.discover\.label"\)\}/);
    expect(linkHtml).toContain('t("home.discover.label")');
  });

  it("D11-F5: the session-card CTA name contains its visible CTA text (source pin)", () => {
    const code = readCode("src/components/cards/PremiumSessionCard.tsx");
    // The aria-label must be assembled from the same translated strings the
    // button renders, in the same order — that is what makes the name contain
    // the visible text in every locale without per-locale string surgery.
    const at = code.indexOf('t("sessions.card.join")');
    expect(at, "the CTA must still name its visible state word").toBeGreaterThan(-1);
    const label = code.slice(Math.max(0, at - 500), at + 700);
    expect(label).toContain('t("sessions.card.join")');
    expect(label).toContain('t("sessions.card.tapViewJoin")');
    expect(label).toContain('t("sessions.card.addWaitlist")');
    expect(label).toContain('t("sessions.card.sendRequest")');
    // …and it must end with the session title, which is not visible on the card.
    expect(label).toContain("s.title");
    // The component must no longer reach for the old hand-written aria
    // strings — the name is derived from the visible text now. Deleting the
    // now-dead keys from the dictionary is NOT asserted here: `src/lib/i18n.tsx`
    // belongs to lane LG, so that cleanup is a REQUEST recorded in
    // lanes/ux.md rather than an edit made from this lane.
    expect(code).not.toContain("sessions.card.viewJoinAria");
    expect(code).not.toContain("sessions.card.requestJoinAria");
    expect(code).not.toContain("sessions.card.joinWaitlistAria");
  });

  // -------------------------------------------------------------------------
  // 6. D11-F6 — heading order on /
  // -------------------------------------------------------------------------

  it("D11-F6: HomeCompeteCard is an h2, so nothing skips a level after the hero h1", async () => {
    const { HomeCompeteCard } = await import("@/components/home/HomeCompeteCard");

    // Source pin first — the cheapest, most stable form of this check.
    const code = readCode("src/components/home/HomeCompeteCard.tsx");
    expect(code).toContain("<h2");
    expect(code).not.toContain("<h3");

    // Then the real thing: an h1 followed by the card must not skip a level.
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
    // T080/T081 and the target-size *spacing* part of D11-F4 cannot be proven
    // from a unit test. They stay open in the lane file until a published SHA
    // is measured in Phase D. This test exists so that claim is not forgotten.
    const lane = readFileSync(resolve(root, "specs/022-launch-exit-control-and-growth/lanes/ux.md"), "utf8");
    expect(lane).toContain("Phase D");
  });
});
