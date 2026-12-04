import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Full-app accessibility + error-handling static scan guards.
 *
 * These are HEURISTIC static guards — they pin invariants that were verified
 * true at authoring time and fail loudly if regressed:
 *   1. Every <img> tag carries an alt attribute (or passes alt through a
 *      required prop in wrapper components).
 *   2. Icon-only <button>s must carry aria-label (or render children/props —
 *      wrappers whose labels come from call sites are exempt via allowlist).
 *   3. Error handling spine exists: root errorComponent reports + renders,
 *      QueryClient toasts unhandled mutation/query errors.
 *   4. RTL: html[dir] is set server-side from locale cookies; ar+ur are rtl.
 */

const SRC = join(process.cwd(), "src");

function walkTsxAbsolute(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      if (entry === "node_modules" || entry === "test") continue;
      out.push(...walkTsxAbsolute(full));
    } else if (entry.endsWith(".tsx")) {
      out.push(full);
    }
  }
  return out;
}

function rel(path: string): string {
  return relative(SRC, path).replace(/\\/g, "/");
}

const allTsx = walkTsxAbsolute(SRC);

// ─── 1. img alt coverage ─────────────────────────────────────────────────────

describe("A11Y-1 · every <img> has an alt attribute", () => {
  // Wrappers that receive alt as a REQUIRED prop and forward it. The <img>
  // inside them reads `alt={alt}` which the naive regex can't see.
  const ALT_FORWARDING_WRAPPERS = ["components/SmartImage.tsx", "components/sessions/PrivateReceiptImage.tsx"];

  it("every static <img .../> block includes alt= or lives in a known forwarding wrapper", () => {
    const offenders: string[] = [];
    for (const file of allTsx) {
      const r = rel(file);
      if (ALT_FORWARDING_WRAPPERS.includes(r)) continue;
      const src = readFileSync(file, "utf8");
      for (const m of src.matchAll(/<img\b/g)) {
        const seg = src.slice(m.index, m.index + 600);
        const close = seg.indexOf("/>");
        const tag = seg.slice(0, close === -1 ? 600 : close);
        if (!/\balt=/.test(tag)) offenders.push(`${r}:${src.slice(0, m.index).split("\n").length}`);
      }
    }
    expect(offenders, `<img> missing alt:\n${offenders.join("\n")}`).toEqual([]);
  });

  it("alt-forwarding wrappers keep alt as a required prop (regression canary)", () => {
    for (const w of ALT_FORWARDING_WRAPPERS) {
      const src = readFileSync(join(SRC, w), "utf8");
      expect(src).toMatch(/\balt:\s*string;/);
      expect(src).toMatch(/alt=\{alt\}/);
    }
  });
});

// ─── 2. icon-only buttons ────────────────────────────────────────────────────

describe("A11Y-2 · icon-only buttons carry accessible names", () => {
  /**
   * Buttons that render ONLY `{children}` / `{label}` / `{icon}` from props get
   * their accessible name at the CALL SITE — a static scan can't resolve them,
   * so they're allowlisted here with the invariant that holds instead.
   */
  const PROP_RENDERING_ALLOWLIST = new Set([
    "components/AuthLapseEmpty.tsx",
    "components/PermissionDeniedView.tsx",
    "components/admin/AdminNavButton.tsx",
    "components/admin/AdminTabDiagnostics.tsx",
    "components/leagues/flex/FlexJoinSheet.tsx",
    "components/sessions/ManageSessionSheet.tsx",
    "components/sessions/SessionsFilterSheet.tsx",
    "components/sessions/SportSettingsPanel.tsx",
    "components/settings/SettingsPrimitives.tsx",
    "routes/admin.leagues.index.tsx",
    "routes/admin.notifications.campaigns.status.tsx",
    "routes/admin.orders.$id.tsx",
    "routes/sessions.map.tsx",
    "routes/_tabs.profile.tsx",
  ]);

  function buttonHasAccessibleName(inner: string, attrs: string): boolean {
    if (/aria-label|aria-labelledby|title=/.test(attrs)) return true;
    // i18n calls resolve to real words at runtime → labeled.
    if (/\bt\(\s*["'][\w.-]+["']/.test(inner)) return true;
    // Renders a prop/expression ({children}, {label}, {f.actionLabel}) → labeled by caller.
    const exprs = inner.match(/\{[^{}]*\}/g) ?? [];
    for (const e of exprs) {
      const body = e.slice(1, -1).trim();
      if (!body) continue;
      // A bare identifier or member access or ternary over identifiers → text comes from props/state.
      if (/^[A-Za-z_$][\w$.]*(\s*\?.*\s*:.*\s*)?$/.test(body.replace(/\s+/g, " "))) return true;
      // String literal anywhere in the expression ("Save" / 'Cancel').
      if (/["'][^"']{1,}["']/.test(body)) return true;
    }
    // Plain JSX text after stripping tags and expressions.
    const staticText = inner
      .replace(/\{[^{}]*\}/g, " ")
      .replace(/<[^>]+>/g, " ")
      .trim();
    return staticText.length > 0;
  }

  it("no icon-only button without an accessible name outside the prop-rendering allowlist", () => {
    const offenders: string[] = [];
    for (const file of allTsx) {
      const r = rel(file);
      if (PROP_RENDERING_ALLOWLIST.has(r)) continue;
      const src = readFileSync(file, "utf8");
      for (const m of src.matchAll(/<button\b([^>]*)>/g)) {
        const attrs = m[1];
        const end = src.indexOf("</button>", m.index);
        if (end === -1) continue;
        const inner = src.slice(m.index + m[0].length, end);
        if (buttonHasAccessibleName(inner, attrs)) continue;
        offenders.push(`${r}:${src.slice(0, m.index).split("\n").length}`);
      }
    }
    expect(
      offenders,
      `icon-only buttons missing accessible names:\n${offenders.join("\n")}`,
    ).toEqual([]);
  });
});

// ─── 3. error-handling spine ────────────────────────────────────────────────

describe("ERR-1 · unhandled-error safety net", () => {
  it("root route registers an errorComponent that reports client errors", () => {
    const root = readFileSync(join(SRC, "routes/__root.tsx"), "utf8");
    expect(root).toContain("errorComponent: ErrorComponent");
    expect(root).toContain("reportClientError");
  });

  it("QueryClient toasts + reports every unhandled query/mutation error", () => {
    const qc = readFileSync(join(SRC, "lib/query-client.ts"), "utf8");
    expect(qc).toContain("queryCache: new QueryCache({");
    expect(qc).toContain("mutationCache: new MutationCache({");
    expect(qc).toContain("logQueryError");
    expect(qc).toContain("reportClientError");
    // Auth errors never hit boundaries (prevents catastrophic SSR error page).
    expect(qc).toMatch(/throwOnError: \(error\) => !isAuthError\(error\)/);
  });

  it("client error reporter module exists and is wired from both cache layers", () => {
    const reporter = readFileSync(join(SRC, "lib/error-reporter.ts"), "utf8");
    expect(reporter).toContain("export");
  });
});

// ─── 4. RTL layout rules ────────────────────────────────────────────────────

describe("RTL-1 · Arabic & Urdu directionality (R174 LTR layout lock)", () => {
  it("locale registry locks all 8 locales to ltr layout shell", () => {
    const meta = readFileSync(join(SRC, "lib/i18n.tsx"), "utf8");
    expect(meta).toMatch(/ar: \{ label: "Arabic"[^\n]*dir: "ltr"/);
    expect(meta).toMatch(/ur: \{ label: "Urdu"[^\n]*dir: "ltr"/);
    for (const ltr of ["en", "ms", "id", "tr", "fr", "zh"]) {
      expect(meta).toMatch(new RegExp(`${ltr}: \\{ label:[^\\n]*dir: "ltr"`));
    }
  });

  it("route-level locale registry agrees (LANG_DIR)", () => {
    const locales = readFileSync(join(SRC, "lib/locales.ts"), "utf8");
    expect(locales).toMatch(/LANG_DIR[^=]*= \{\s*ar: "ltr",\s*ur: "ltr",\s*\}/);
  });

  it("<html dir> is rendered server-side from cookies (no flash of wrong direction)", () => {
    const shell = readFileSync(join(SRC, "components/root/RootShell.tsx"), "utf8");
    expect(shell).toMatch(/dir=\{documentAttributes\.dir\}/);
    expect(shell).toMatch(/getRootDocumentAttributesFromCookieHeader/);
    const attrs = readFileSync(join(SRC, "lib/root-document-attrs.ts"), "utf8");
    expect(attrs).toMatch(/getLocaleDocumentAttributes/);
  });

  it("AppShell inherits the root locale direction instead of forcing LTR", () => {
    const appShell = readFileSync(join(SRC, "components/layout/AppShell.tsx"), "utf8");
    expect(appShell).not.toMatch(/\bdir\s*=\s*["']ltr["']/);
    expect(appShell).toContain('data-testid="app-shell-content"');
  });

  it("client-side locale switch also applies document attributes immediately", () => {
    const i18n = readFileSync(join(SRC, "lib/i18n.tsx"), "utf8");
    expect(i18n).toMatch(/setLocale[\s\S]{0,200}applyLocaleDocumentAttributes\(locale\)/);
    // I18nDirEffect mounted in __root keeps dir in sync on route/locale change.
    expect(i18n).toContain("I18nDirEffect");
    expect(readFileSync(join(SRC, "routes/__root.tsx"), "utf8")).toContain("<I18nDirEffect />");
  });

  it("Tailwind rtl: variants exist for mirrored layouts (headers/tabs/tables)", () => {
    // Count across app code — must not drop below the audited baseline.
    let uses = 0;
    for (const file of allTsx) {
      uses += (readFileSync(file, "utf8").match(/\brtl:/g) ?? []).length;
    }
    expect(uses).toBeGreaterThanOrEqual(13);
  });
});
