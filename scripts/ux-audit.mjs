#!/usr/bin/env node
/**
 * Spec 014 T-014-140 — UI/Product Experience Auditor harness (FR-248).
 *
 * Makes the auditor pass executable and repeatable instead of a matter of taste.
 * For each surface, at each width, in each theme, it records SIX results:
 *
 *   1. bodyScrollWidth == viewport width        (no horizontal overflow)
 *   2. every interactive target >= 44x44 CSS px (touch target)
 *   3. no text below 4.5:1 contrast             (WCAG AA body text)
 *   4. a visible focus ring on keyboard tab     (focus visibility)
 *   5. empty and error states render honest copy with a working recovery control
 *   6. every control that LOOKS interactive produces an observable effect
 *
 * Check 6 is the one that keeps catching real defects and is never dropped.
 *
 * HONESTY RULES (binding, from delta-a2 §5.2 and the T-014-025 harness):
 *   - The browser that actually won is recorded in the JSON. A CDP run is
 *     labelled CDP and is NEVER reported as a Playwright pass.
 *   - Auditing a local build is recorded as LOCAL, never as deployed.
 *   - A checker that has never failed has not been tested: `--self-test` runs
 *     the harness against a scratch fixture that violates every check and
 *     REQUIRES the harness to fail. Exit 0 there is itself a failure.
 *
 * Usage:
 *   node scripts/ux-audit.mjs --base <url> --out <dir> [--surfaces a,b] [--widths 320,375]
 *   node scripts/ux-audit.mjs --self-test --out <dir>
 */
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
/** Accepts both `--name=value` and `--name value`; a missing value falls back. */
const argVal = (n, d = null) => {
  const eq = args.find((a) => a.startsWith(`--${n}=`));
  if (eq) return eq.slice(n.length + 3);
  const i = args.indexOf(`--${n}`);
  if (i !== -1 && args[i + 1] && !args[i + 1].startsWith("--")) return args[i + 1];
  return d;
};
const SELF_TEST = args.includes("--self-test");
const BASE = argVal("base", "http://127.0.0.1:4319");
const BASE_ORIGIN = new URL(BASE).origin;
const OUT_DIR = argVal("out", "specs/014-final-public-release-closure/evidence/ux-audit");
const WIDTHS = argVal("widths", "320,360,375,390,430,768")
  .split(",")
  .map((w) => Number(w.trim()))
  .filter(Boolean);

/** The seven destinations plus the two money surfaces. */
// `/` is deliberately absent: in `wrangler dev` the built public/index.html
// native shell shadows the home route and redirects to https://ilwirsports.app,
// so auditing `/` audited PRODUCTION while the report said local. The same-origin
// guard below now turns any such redirect into a failed surface.
const DEFAULT_SURFACES = ["/sessions", "/chats", "/clubs", "/deen", "/store", "/profile"];
const SURFACES = argVal("surfaces") ? argVal("surfaces").split(",").map((s) => s.trim()) : DEFAULT_SURFACES;

/** A local build is NOT a deployed build. This is recorded, not assumed. */
const TARGET_KIND = /^https?:\/\/(127\.0\.0\.1|localhost)/.test(BASE) ? "LOCAL" : "DEPLOYED";

// ---------------------------------------------------------------------------
// The six checks, as in-page functions returning a numeric or boolean result.
// ---------------------------------------------------------------------------

/** 1. Horizontal overflow. */
const CHECK_OVERFLOW = () => {
  const de = document.documentElement;
  return {
    bodyScrollWidth: de.scrollWidth,
    viewportWidth: de.clientWidth,
    ok: de.scrollWidth <= de.clientWidth + 1,
  };
};

/** 2. Touch targets. Returns the offenders, not just a verdict. */
const CHECK_TARGETS = () => {
  const MIN = 44;
  const sel = 'a[href], button, input, select, textarea, [role="button"], [role="link"], [role="tab"], [tabindex]:not([tabindex="-1"])';
  const offenders = [];
  let checked = 0;
  for (const el of document.querySelectorAll(sel)) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue; // not rendered
    const style = getComputedStyle(el);
    if (style.visibility === "hidden" || style.display === "none" || style.opacity === "0") continue;
    checked++;
    // A control may expand its hit area with an ::after/::before pseudo-
    // element (this app's .tap-44 does exactly that: a min 44x44 invisible
    // overlay, chosen deliberately over growing the visual box because the
    // header rail is dense). getBoundingClientRect does not see it, so a
    // checker that ignores pseudo-elements flags every such control.
    let hit = { w: r.width, h: r.height, via: "box" };
    for (const pseudo of ["::after", "::before"]) {
      const ps = getComputedStyle(el, pseudo);
      if (ps.content === "none" || ps.content === "normal" || !ps.content) continue;
      if (ps.position !== "absolute" && ps.position !== "fixed") continue;
      // The pseudo's box: from its own size, or from the offsets the sheet uses.
      const w = Math.max(
        parseFloat(ps.minWidth) || 0,
        parseFloat(ps.width) || 0,
      );
      const h = Math.max(
        parseFloat(ps.minHeight) || 0,
        parseFloat(ps.height) || 0,
      );
      if (w >= MIN && h >= MIN) {
        hit = { w: Math.max(w, r.width), h: Math.max(h, r.height), via: "pseudo" };
        break;
      }
    }
    // A small control nested inside a larger interactive parent does not need
    // its own 44px box: the parent is the hit target. The app's tab bar uses
    // a 36x36 icon span inside a min-h-[44px] anchor; flagging the span alone
    // double-counts a control that already meets the minimum.
    // Sub-pixel tolerance: `min-height: 44px` can measure 43.9999 on a
    // fractional layout and then round to 44 in the report, so a bare `< 44`
    // rejects a control that meets the minimum. Half a pixel is display
    // rounding, not a defect.
    if (hit.w < MIN - 0.5 || hit.h < MIN - 0.5) {
      let parentCovers = false;
      for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
        if (!n.matches(sel)) continue;
        const pr = n.getBoundingClientRect();
        const pst = getComputedStyle(n);
        if (pr.width >= MIN && pr.height >= MIN && pst.visibility !== "hidden") {
          parentCovers = true;
          break;
        }
      }
      if (parentCovers) continue;
      offenders.push({
        tag: el.tagName.toLowerCase(),
        text: (el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 48),
        w: Math.round(hit.w),
        h: Math.round(hit.h),
        via: hit.via,
      });
    }
  }
  return { checked, minPx: MIN, offenders: offenders.slice(0, 20), offenderCount: offenders.length, ok: offenders.length === 0 };
};

/** 3. Contrast, computed from the rendered colours rather than a token list. */
const CHECK_CONTRAST = () => {
  // All colour math must live INSIDE this function: page.evaluate serialises
  // the function alone, so it cannot see anything defined outside it.
  //
  // Computed styles are NOT all rgb(). This app's Tailwind v4 build computes
  // to oklab(... / a), oklch(...), lab(...), and rgb()/rgba() with either
  // commas or spaces. Chrome does NOT normalise any of these (canvas fillStyle
  // and CSSOM round-trip both return the original oklab() verbatim —
  // verified live), so every format is parsed here by hand.
  const parse = (c) => {
    const s = String(c || "").trim();
    // rgb()/rgba(), comma OR space separated, with optional / alpha
    let m = s.match(/^rgba?\(\s*([\d.]+)%?,?\s*([\d.]+)%?,?\s*([\d.]+)%?(?:\s*[\/,]\s*([\d.]+))?\s*\)$/);
    if (m) {
      const [r, g, b, a] = m.slice(1, 5).map((x) => (x === undefined ? 1 : parseFloat(x)));
      return { r: r <= 1 ? r * 255 : r, g: g <= 1 ? g * 255 : g, b: b <= 1 ? b * 255 : b, a };
    }
    // lab()/oklab(L a b [/ alpha])
    m = s.match(/^(?:ok)?lab\(\s*([\d.]+(?:e-\d+)?)\s+(-?[\d.]+)\s+(-?[\d.]+)(?:\s*\/\s*([\d.]+))?\s*\)/);
    if (m) {
      const L = parseFloat(m[1]), a2 = parseFloat(m[2]), b2 = parseFloat(m[3]), al = m[4] ? parseFloat(m[4]) : 1;
      return { ...labToSrgb(L, a2, b2), a: al };
    }
    // oklch(L C H [/ alpha])
    m = s.match(/^oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\s*\)/);
    if (m) {
      const L = parseFloat(m[1]), C = parseFloat(m[2]), Hdeg = parseFloat(m[3]), al = m[4] ? parseFloat(m[4]) : 1;
      const h = (Hdeg * Math.PI) / 180;
      return { ...labToSrgb(L, Math.cos(h) * C, Math.sin(h) * C), a: al };
    }
    if (s === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
    return null;
  };
  // OKLab -> sRGB (shared by lab() and oklch()). lab() values are percents of
  // D50 white; the scaling below folds that in.
  function labToSrgb(L, a, b) {
    // oklab uses 1.0 = white; CSS lab() uses 100 = white. Scale on the way in.
    if (L > 1.5) { L /= 100; a /= 100; b /= 100; }
    const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
    const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
    const s_ = L - 0.0894841775 * a - 1.291485548 * b;
    const l = l_ ** 3, m = m_ ** 3, s = s_ ** 3;
    const R = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
    const G = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
    const B = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
    const enc = (v) => {
      v = Math.min(1, Math.max(0, v));
      return v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
    };
    return { r: enc(R) * 255, g: enc(G) * 255, b: enc(B) * 255 };
  }
  const lum = ({ r, g, b }) => {
    const f = (v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const ratio = (a, b) => {
    const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x);
    return (l1 + 0.05) / (l2 + 0.05);
  };
  /**
   * Composite a translucent foreground over its background.
   *
   * Without this, `rgba(245,245,245,0.4)` on a near-black ground is read as
   * solid white and scores ~18:1 instead of ~2.6:1 — the exact defect this
   * check exists to catch. Alpha is the whole point of a "faint" label.
   */
  const over = (fg, bg) => ({
    r: fg.r * fg.a + bg.r * (1 - fg.a),
    g: fg.g * fg.a + bg.g * (1 - fg.a),
    b: fg.b * fg.a + bg.b * (1 - fg.a),
    a: 1,
  });
  /** Does this element or any ancestor paint a background-image? */
  const hasBgImage = (el) => {
    let n = el;
    while (n && n !== document.documentElement) {
      if (getComputedStyle(n).backgroundImage !== "none") return true;
      n = n.parentElement;
    }
    return false;
  };

  /**
   * Background candidates behind this element when a background-image is in
   * play. NOTE ON METHOD: this reads the gradient's DECLARED colour stops from
   * the computed style — it does not sample rendered pixels (which would need a
   * DOM-to-canvas pass this harness does not have). That is strictly better
   * than the flat walk, which measured the colour BEHIND the gradient, but it
   * is an approximation and the field name in the JSON says so. Text is scored
   * against every stop, so a gradient cannot hide a failing pair behind a
   * comfortable average.
   */
  const bgStopsFromImage = (el) => {
    let n = el;
    while (n && n !== document.documentElement) {
      const cs = getComputedStyle(n);
      const img = cs.backgroundImage;
      if (img && img !== "none") {
        const raw = String(img).match(/(?:rgba?|oklab|oklch|lab|color)\([^)]*\)/g);
        if (raw) {
          const parsed = raw.map(parse).filter(Boolean);
          if (parsed.length) return parsed;
        }
      }
      const c = parse(cs.backgroundColor);
      if (c && c.a > 0.5) return [c];
      n = n.parentElement;
    }
    return null;
  };

  /** Walk up for the first sufficiently opaque background. */
  const bgOf = (el) => {
    let n = el;
    while (n && n !== document.documentElement) {
      const c = parse(getComputedStyle(n).backgroundColor);
      if (c && c.a > 0.5) return c;
      n = n.parentElement;
    }
    return { r: 255, g: 255, b: 255, a: 1 };
  };

  const offenders = [];
  let checked = 0;
  for (const el of document.querySelectorAll("p, span, a, li, h1, h2, h3, h4, label, button, td, th, div")) {
    // Only leaf-ish nodes: a parent's colour is not what the user reads.
    if (el.children.length > 0) continue;
    const text = (el.textContent || "").trim();
    if (!text) continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    const st = getComputedStyle(el);
    if (st.visibility === "hidden" || st.opacity === "0") continue;

    const fgRaw = parse(st.color);
    if (!fgRaw) continue;
    // Background: if any ancestor paints a background-IMAGE (gradient, photo),
    // that ancestor's backgroundColor is rgba(0,0,0,0), so walking colours up
    // the tree lands on whatever flat colour sits BEHIND the gradient and
    // measures the wrong pair. Every one of the 168 findings this harness
    // produced on 2026-09-22 was that: near-black text on a near-black
    // `bg-background`, while the real badge underneath was a bright gradient.
    // When a background-image is in play, score against its declared colour
    // stops instead. The flat walk stays as the fallback.
    let bg = bgOf(el);
    if (hasBgImage(el)) {
      const sampled = bgStopsFromImage(el);
      if (sampled && sampled.length) bg = sampled;
    }
    const bgs = Array.isArray(bg) ? bg : [bg];
    // Effective opacity = the element's own opacity x the colour's alpha.
    const elemOpacity = parseFloat(st.opacity || "1");
    const effAlpha = fgRaw.a * elemOpacity;
    // Fully transparent text is invisible, not unreadable: an icon-only
    // control's hidden label or a decorative glyph. It has no contrast
    // requirement, and flagging it as 0:1 is a harness false positive.
    if (effAlpha < 0.05) continue;
    const fg = over({ ...fgRaw, a: effAlpha }, bg);

    const size = parseFloat(st.fontSize);
    const bold = parseInt(st.fontWeight, 10) >= 700;
    // WCAG "large text": >=24px, or >=18.66px bold. Threshold 3:1 there.
    const large = size >= 24 || (bold && size >= 18.66);
    const need = large ? 3 : 4.5;

    // Worst case over every candidate background: text that fails against any
    // colour it can sit on fails.
    let cr = Infinity;
    let worst = bgs[0];
    for (const cand of bgs) {
      const c = ratio(over({ ...fgRaw, a: effAlpha }, cand), cand);
      if (c < cr) { cr = c; worst = cand; }
    }
    checked++;
    if (cr < need) {
      offenders.push({
        tag: el.tagName.toLowerCase(),
        text: text.slice(0, 48),
        color: st.color,
        background: `rgb(${Math.round(worst.r)}, ${Math.round(worst.g)}, ${Math.round(worst.b)})`,
        ratio: Math.round(cr * 100) / 100,
        need,
        fontSize: size,
        gradientSampled: Array.isArray(bg),
      });
    }
  }
  return { checked, offenders: offenders.slice(0, 20), offenderCount: offenders.length, ok: offenders.length === 0 };
};

/** 4. A visible focus ring. Measured, not inferred from a class name. */
/**
 * 4. Focus visibility — measured with a REAL keyboard Tab, not a
 *    programmatic .focus().
 *
 * Chrome 153 returns EMPTY STRINGS for getComputedStyle(el, ":focus") and
 * (el, ":focus-visible") because the pseudo-element argument only accepts
 * ::pseudo-elements, not pseudo-CLASSES (verified live: every probe read back
 * outlineStyle "" and boxShadow "", and "" !== "none" made every control look
 * ringed — a total false pass). Only a real Tab press actually sets
 * :focus-visible and gives truthful computed styles, so this check is run by
 * the driver (see runFocusAudit) and not inside page.evaluate.
 */
const CHECK_FOCUS_LIST = () => {
  const sel = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';
  const els = Array.from(document.querySelectorAll(sel)).filter((el) => {
    const r = el.getBoundingClientRect();
    const st = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && st.visibility !== "hidden";
  });
  return els.map((el) => ({
    selector: null, // filled by the driver from the tab order
    tag: el.tagName.toLowerCase(),
    text: (el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 48),
    cls: el.getAttribute("class") || "",
  }));
};

/** 5. Honest empty/error copy plus a recovery control. */
const CHECK_STATES = () => {
  const text = (document.body?.innerText || "").toLowerCase();
  // Dishonest copy: a failure rendered as emptiness, or a bare "something went wrong".
  const DISHONEST = [
    { re: /something went wrong(?!.*try)/i, why: "bare failure with no recovery" },
    { re: /\berror\b\s*:?\s*$/, why: "trailing bare error label" },
  ];
  const hits = DISHONEST.filter((d) => d.re.test(text)).map((d) => d.why);
  // A recovery control must exist on any surface that admits a failure.
  const admitsFailure = /couldn't|could not|failed|error|unavailable|offline/i.test(text);
  const recovery = Array.from(document.querySelectorAll("button, a[href]")).some((el) =>
    /try again|retry|reload|refresh|back|go home|sign in|log in/i.test((el.textContent || "").trim()),
  );
  const ok = hits.length === 0 && (!admitsFailure || recovery);
  return { dishonestCopy: hits, admitsFailure, hasRecoveryControl: recovery, ok };
};

/** 6. Every control that LOOKS interactive must produce an observable effect. */
const CHECK_DEAD_CONTROLS = () => {
  const sel = 'button:not([disabled]), [role="button"]:not([aria-disabled="true"])';
  const candidates = Array.from(document.querySelectorAll(sel)).filter((el) => {
    const r = el.getBoundingClientRect();
    const st = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && st.visibility !== "hidden" && st.pointerEvents !== "none";
  });
  // A control is "wired" if it has any of: a click handler, a form owner, an
  // href, a data attribute a framework binds to, or a type that submits.
  // React attaches listeners at the root, so `onclick` is null for every
  // React control — this check looks for the SURROUNDING evidence instead.
  const dead = [];
  for (const el of candidates) {
    const hasForm = !!el.form || el.getAttribute("type") === "submit";
    const hasHref = el.tagName === "A" && el.hasAttribute("href");
    const hasAria = el.hasAttribute("aria-controls") || el.hasAttribute("aria-expanded") || el.hasAttribute("aria-haspopup");
    const hasBinding = Array.from(el.attributes).some((a) =>
      a.name.startsWith("data-") && /action|command|mutation|submit|toggle|open/i.test(a.name),
    );
    const reactProps = Object.keys(el).some((k) => k.startsWith("__reactProps"));
    if (!hasForm && !hasHref && !hasAria && !hasBinding && !reactProps) {
      dead.push({
        tag: el.tagName.toLowerCase(),
        text: (el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 48),
      });
    }
  }
  return { checked: candidates.length, deadControls: dead.slice(0, 20), deadCount: dead.length, ok: dead.length === 0 };
};

const CHECKS = {
  overflow: CHECK_OVERFLOW,
  targets: CHECK_TARGETS,
  contrast: CHECK_CONTRAST,
  focus: CHECK_FOCUS_LIST,
  states: CHECK_STATES,
  deadControls: CHECK_DEAD_CONTROLS,
};

// ---------------------------------------------------------------------------
// The negative-control fixture: violates every check on purpose.
// ---------------------------------------------------------------------------
const FIXTURE_HTML = `<!doctype html><html><head><meta charset="utf-8">
<style>
  body { margin:0; background:#0b0b0c; color:#8a8a8a; font: 14px system-ui; }
  .overflow { width: 900px; height: 20px; background:#111; }
  /* a 30px button, the exact control delta-a2 §5.2 names */
  button.tiny { width:30px; height:30px; padding:0; border:0; background:#1a1a1a; color:#8a8a8a; }
  /* text-pearl/40 on a dark ground: fails 4.5:1 */
  p.faint { color: rgba(245,245,245,0.4); }
  /* no focus ring at all — kills :focus AND :focus-visible (Chrome draws a
     default ring from :focus-visible, so both must be suppressed to fail) */
  button.nofocus:focus, button.nofocus:focus-visible {
    outline: none; box-shadow: none; border-color: inherit;
  }
  /* Chrome's default focus ring IS "auto 1px" with a real colour — that is a
     visible ring and must NOT be flagged. */
  button.uadefault { background:#222; color:#ddd; }
  /* a control that looks interactive and does nothing */
  .dead { width:80px; height:48px; background:#222; color:#ddd; }
  /* oklch pair: mist-on-onyx via the app's real token format. These two
     oklch values sit at ~3.2:1 — dark-theme --mist on --background. */
  p.oklchlow { color: oklch(0.30 0.01 250); background: oklch(0.16 0.015 160); }
  /* a small control whose hit area is expanded by a pseudo-element, exactly
     like the app's .tap-44: must NOT be flagged */
  .tap { position: relative; width:32px; height:24px; background:#222; color:#ddd; }
  .tap::after { content:""; position:absolute; left:50%; top:50%; transform:translate(-50%,-50%);
                min-width:44px; min-height:44px; width:100%; height:100%; }
  /* a small control with a decorative (non-hit-area) pseudo: must STILL be flagged */
  .deco { position: relative; width:30px; height:30px; background:#222; color:#ddd; }
  .deco::after { content:""; position:absolute; inset:0; border-radius:4px; }
</style></head><body>
  <div class="overflow">wide</div>
  <button class="tiny" aria-label="tiny target">x</button>
  <p class="faint">low contrast body copy</p>
  <p class="oklchlow">oklch low contrast copy</p>
  <button class="nofocus" aria-label="no focus ring">no ring</button>
  <button class="uadefault" aria-label="default ua ring">ua default</button>
  <button class="tap" aria-label="tap expanded">tap</button>
  <button class="deco" aria-label="deco pseudo small">deco</button>
  <div class="dead" role="button" aria-label="dead control" tabindex="0">looks clickable</div>
  <p>Something went wrong</p>
</body></html>`;

// ---------------------------------------------------------------------------

/**
 * Tab through the focusable elements and read the computed style of whichever
 * element is actually :focus. This is the only way to get truthful values.
 */
async function runFocusAudit(page) {
  const list = await page.evaluate(() => {
    const sel = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';
    return Array.from(document.querySelectorAll(sel)).filter((el) => {
      const r = el.getBoundingClientRect();
      const st = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && st.visibility !== "hidden";
    }).length;
  });
  if (!list) return { checked: 0, ok: true, note: "no focusable elements" };

  const missing = [];
  let withRing = 0;
  let checked = 0;
  // Start from the body so the first Tab lands on the first control.
  await page.evaluate(() => document.body.focus());
  for (let i = 0; i < Math.min(list, 40); i++) {
    await page.keyboard.press("Tab");
    const res = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return { done: true };
      const st = getComputedStyle(el);
      const outlineVisible = st.outlineStyle !== "none" && parseFloat(st.outlineWidth || "0") > 0;
      // box-shadow: none vs "" matters: Chrome gives "" on some elements, and
      // an empty string is NOT a ring.
      const shadow = st.boxShadow || "none";
      const ringShadow = shadow !== "none" && shadow !== "";
      return {
        done: false,
        tag: el.tagName.toLowerCase(),
        text: (el.getAttribute("aria-label") || el.textContent || "").trim().slice(0, 48),
        outline: `${st.outlineStyle} ${st.outlineWidth}`,
        boxShadow: shadow.slice(0, 40),
        outlineVisible,
        ringShadow,
      };
    });
    if (res.done) break;
    checked++;
    if (res.outlineVisible || res.ringShadow) withRing++;
    else missing.push({ tag: res.tag, text: res.text, outline: res.outline, boxShadow: res.boxShadow });
  }
  return {
    checked,
    withVisibleRing: withRing,
    missingRing: missing.slice(0, 20),
    missingCount: missing.length,
    ok: missing.length === 0,
  };
}

async function main() {
  let chromium;
  try {
    ({ chromium } = await import("playwright"));
  } catch (e) {
    console.error("PLAYWRIGHT_UNAVAILABLE:", e.message);
    console.error("Per the evidence README: do NOT substitute a CDP run and call it a Playwright pass.");
    process.exit(3);
  }

  let browser;
  let browserLabel = null;
  // Same chain as T-014-025: the bundled headless shell ICU-aborts on this
  // host, so fall through to a real channel rather than reporting a false
  // BLOCKED. Whichever wins is recorded — "Chrome 153" is not "bundled Chromium".
  const CHAIN = [
    { label: "chromium", opts: {} },
    { label: "chrome", opts: { channel: "chrome" } },
    { label: "msedge", opts: { channel: "msedge" } },
  ];
  let launchError = null;
  for (const c of CHAIN) {
    try {
      browser = await chromium.launch(c.opts);
      browserLabel = `${c.label} ${browser.version()}`;
      break;
    } catch (e) {
      launchError = e;
    }
  }
  if (!browser) {
    console.error("PLAYWRIGHT_LAUNCH_FAILED:", launchError?.message?.split("\n")[0]);
    process.exit(3);
  }

  mkdirSync(OUT_DIR, { recursive: true });

  const targets = SELF_TEST
    ? [{ surface: "SELF_TEST_FIXTURE", url: null, fixture: true }]
    : SURFACES.map((s) => ({ surface: s, url: BASE.replace(/\/$/, "") + s, fixture: false }));

  const report = {
    task: "T-014-140",
    generatedAt: new Date().toISOString(),
    base: SELF_TEST ? null : BASE,
    targetKind: SELF_TEST ? "FIXTURE" : TARGET_KIND,
    browser: browserLabel,
    mode: "PLAYWRIGHT",
    widths: WIDTHS,
    checks: Object.keys(CHECKS),
    surfaces: [],
  };

  for (const t of targets) {
    for (const w of WIDTHS) {
      for (const theme of ["light", "dark"]) {
        const ctx = await browser.newContext({
          viewport: { width: w, height: 900 },
          deviceScaleFactor: 1,
          colorScheme: theme,
        });
        const page = await ctx.newPage();
        const entry = { surface: t.surface, width: w, theme, results: {}, consoleErrors: [] };

        page.on("pageerror", (e) => entry.consoleErrors.push(String(e).slice(0, 200)));

        try {
          if (t.fixture) {
            await page.setContent(FIXTURE_HTML, { waitUntil: "load" });
          } else {
            await page.goto(t.url, { waitUntil: "domcontentloaded", timeout: 30000 });
            // Let client data settle without waiting forever on a skeleton.
            await page.waitForTimeout(1200);
            // Same-origin guard: a cross-origin landing is a failed surface, not
            // a measurement. See the DEFAULT_SURFACES note.
            const landed = new URL(page.url());
            if (landed.origin !== BASE_ORIGIN) {
              entry.offOrigin = page.url();
              entry.unreachable = true;
              entry.loadError = "redirected off-origin to " + landed.origin;
              report.surfaces.push(entry);
              await ctx.close();
              continue;
            }
          }
        } catch (e) {
          // A surface that never loaded was NOT audited. Counting it as clean
          // is the false pass this harness exists to prevent: 84 "measurements"
          // with zero findings while every page was ERR_CONNECTION_REFUSED is
          // exactly how a broken target reads as a passing audit.
          entry.loadError = String(e).slice(0, 200);
          entry.unreachable = true;
          report.surfaces.push(entry);
          await ctx.close();
          continue;
        }

        for (const [name, fn] of Object.entries(CHECKS)) {
          try {
            if (name === "focus") {
              entry.results[name] = await runFocusAudit(page);
            } else {
              entry.results[name] = await page.evaluate(fn);
            }
        } catch (e) {
            entry.results[name] = { ok: null, error: String(e).slice(0, 160) };
          }
        }
        report.surfaces.push(entry);
        await ctx.close();
      }
    }
  }

  await browser.close();

  const failing = report.surfaces.filter((s) => Object.values(s.results).some((r) => r && r.ok === false));
  const unreachable = report.surfaces.filter((s) => s.unreachable);
  report.summary = {
    surfacesMeasured: report.surfaces.filter((s) => !s.unreachable).length,
    surfacesAttempted: report.surfaces.length,
    surfacesUnreachable: unreachable.length,
    surfacesWithFindings: failing.length,
    totalFindings: report.surfaces.reduce(
      (n, s) => n + Object.values(s.results).filter((r) => r && r.ok === false).length,
      0,
    ),
  };

  const file = path.join(OUT_DIR, SELF_TEST ? "self-test.json" : "ux-audit.json");
  writeFileSync(file, JSON.stringify(report, null, 2), "utf8");
  console.log(`browser: ${browserLabel}`);
  console.log(`mode: PLAYWRIGHT  target: ${report.targetKind}`);
  console.log(`measured: ${report.summary.surfacesMeasured} (surface x width x theme)`);
  console.log(`unreachable: ${report.summary.surfacesUnreachable} of ${report.summary.surfacesAttempted}`);
  console.log(`findings: ${report.summary.totalFindings}`);
  console.log(`json: ${file}`);

  if (SELF_TEST) {
    // The fixture violates every check. If the harness reports it clean, the
    // harness is broken — and that is what this exit code asserts.
    const perCheck = {};
    for (const s of report.surfaces) {
      for (const [k, r] of Object.entries(s.results)) {
        if (r && r.ok === false) perCheck[k] = (perCheck[k] ?? 0) + 1;
      }
    }
    const caught = Object.keys(perCheck);
    const missed = Object.keys(CHECKS).filter((k) => !caught.includes(k));
    console.log(`SELF-TEST caught: ${caught.join(", ") || "(none)"}`);
    if (missed.length) {
      console.error(`SELF-TEST FAILED: these checks did NOT fire on a violating fixture: ${missed.join(", ")}`);
      process.exit(1);
    }
    console.log("SELF-TEST PASSED: every check fired on the violating fixture.");
    process.exit(0);
  }

  // An audit in which nothing loaded is not a clean audit. Exit non-zero so a
  // caller cannot mistake an unreachable target for a passing surface.
  if (report.summary.surfacesUnreachable > 0) {
    console.error(
      `UX_AUDIT_UNREACHABLE: ${report.summary.surfacesUnreachable} of ${report.summary.surfacesAttempted} measurements never loaded — NOT a pass.`,
    );
    process.exit(5);
  }

  process.exit(0);
}

main().catch((e) => {
  console.error("UX_AUDIT_CRASH:", e?.stack || e?.message || String(e));
  process.exit(4);
});
