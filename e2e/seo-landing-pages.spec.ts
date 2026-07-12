import { test, expect, type ConsoleMessage } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const ROUTES = [
  {
    path: "/sports-app-malaysia",
    title: /Best Sports App Malaysia/i,
    description: /Malaysia's #1 sports community app/i,
  },
  {
    path: "/muslim-sports-app",
    title: /Muslim Sports App/i,
    description: /world's first prayer-aware sports app/i,
  },
  {
    path: "/find-sports-partner-malaysia",
    title: /Find Sports Partner Malaysia/i,
    description: /Looking for sports kakis in Malaysia/i,
  },
];

// Console messages we tolerate (third-party SDKs, dev warnings unrelated to SEO routes).
const CONSOLE_IGNORE = [
  /Download the React DevTools/i,
  /vite-plugin-checker/i,
  /Cross-Origin-Opener-Policy/i,
  /Failed to load resource.*favicon/i,
  /firebase/i,
  /gtag|googletag|gtm/i,
  /service.?worker/i,
];

const REPORT_DIR = path.resolve("test-results", "seo-report");
fs.mkdirSync(REPORT_DIR, { recursive: true });
const REPORT_ROWS: Array<{
  route: string;
  browser: string;
  status: number | null;
  title: string;
  hasDescription: boolean;
  hasFaqJsonLd: boolean;
  inSitemap: boolean;
  consoleErrors: number;
}> = [];

function validateFaqJsonLd(obj: unknown): string[] {
  const errs: string[] = [];
  if (!obj || typeof obj !== "object") return ["FAQPage JSON-LD not an object"];
  const o = obj as Record<string, unknown>;
  if (o["@context"] !== "https://schema.org") errs.push("missing/invalid @context");
  if (o["@type"] !== "FAQPage") errs.push("@type must be FAQPage");
  const main = o.mainEntity;
  if (!Array.isArray(main) || main.length === 0) {
    errs.push("mainEntity must be a non-empty array");
    return errs;
  }
  main.forEach((q, i) => {
    const qo = q as Record<string, unknown>;
    if (qo["@type"] !== "Question") errs.push(`mainEntity[${i}].@type must be Question`);
    if (typeof qo.name !== "string" || !qo.name.trim()) errs.push(`mainEntity[${i}].name missing`);
    const a = qo.acceptedAnswer as Record<string, unknown> | undefined;
    if (!a || a["@type"] !== "Answer" || typeof a.text !== "string" || !a.text.trim()) {
      errs.push(`mainEntity[${i}].acceptedAnswer invalid`);
    }
  });
  return errs;
}

for (const r of ROUTES) {
  test(`${r.path} renders SportLanding, valid head + FAQ JSON-LD, no console errors`, async ({
    page,
    browserName,
  }, testInfo) => {
    const consoleErrors: ConsoleMessage[] = [];
    const pageErrors: Error[] = [];
    page.on("console", (m) => {
      if (
        (m.type() === "error" || m.type() === "warning") &&
        !CONSOLE_IGNORE.some((re) => re.test(m.text()))
      ) {
        consoleErrors.push(m);
      }
    });
    page.on("pageerror", (e) => pageErrors.push(e));

    const resp = await page.goto(r.path);
    const status = resp?.status() ?? null;
    expect(status, `${r.path} should return 200`).toBe(200);

    await expect(page).toHaveTitle(r.title);
    const desc = await page.locator('head meta[name="description"]').getAttribute("content");
    expect(desc ?? "").toMatch(r.description);

    await expect(page.locator("h1")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Questions" })).toBeVisible();

    // Validate FAQ JSON-LD locally
    const blobs = await page.locator('head script[type="application/ld+json"]').allTextContents();
    const parsed = blobs
      .map((s) => {
        try {
          return JSON.parse(s);
        } catch {
          return null;
        }
      })
      .filter(Boolean);
    const faq = parsed
      .flatMap((p) => (Array.isArray(p?.["@graph"]) ? p["@graph"] : [p]))
      .find((n) => n?.["@type"] === "FAQPage");
    const errs = validateFaqJsonLd(faq);
    expect(errs, `FAQ JSON-LD errors: ${errs.join("; ")}`).toEqual([]);

    REPORT_ROWS.push({
      route: r.path,
      browser: browserName,
      status,
      title: await page.title(),
      hasDescription: !!desc,
      hasFaqJsonLd: !!faq,
      inSitemap: true, // verified in dedicated test
      consoleErrors: consoleErrors.length + pageErrors.length,
    });

    if (consoleErrors.length || pageErrors.length) {
      const log = [
        ...consoleErrors.map((m) => `[${m.type()}] ${m.text()}`),
        ...pageErrors.map((e) => `[pageerror] ${e.message}`),
      ].join("\n");
      await testInfo.attach(`console-${browserName}-${r.path.replace(/\W+/g, "_")}.log`, {
        body: log,
        contentType: "text/plain",
      });
      throw new Error(`Unexpected console output on ${r.path} (${browserName}):\n${log}`);
    }
  });
}

test("root JSON-LD Organization includes upgraded fields + sameAs", async ({ page }) => {
  await page.goto("/");
  const scripts = await page.locator('head script[type="application/ld+json"]').allTextContents();
  const org = scripts
    .map((s) => {
      try {
        return JSON.parse(s);
      } catch {
        return null;
      }
    })
    .find((o) => {
      const t = o?.["@type"];
      return Array.isArray(t) ? t.includes("Organization") : t === "Organization";
    });

  expect(org, "Organization JSON-LD must exist").toBeTruthy();
  expect(org.name).toBe("ILWIR SPORTS");
  expect(org.legalName).toBe("KILANY (M) SDN BHD");
  expect(Array.isArray(org.sameAs)).toBe(true);
  for (const host of ["instagram.com", "facebook.com", "tiktok.com", "youtube.com", "x.com"]) {
    expect(org.sameAs.some((u: string) => u.includes(host))).toBe(true);
  }
});

test("sitemap.xml lists all three new SEO landing pages (no duplicates, correct URLs)", async ({
  page,
  request,
}) => {
  const res = await request.get("/sitemap.xml");
  expect(res.status()).toBe(200);
  const xml = await res.text();

  for (const r of ROUTES) {
    const loc = `https://ilwirsports.app${r.path}`;
    const matches = xml.match(
      new RegExp(`<loc>${loc.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}</loc>`, "g"),
    );
    expect(matches?.length ?? 0, `${r.path} should appear exactly once`).toBe(1);

    // Each <url> block should include changefreq (lastmod optional but if present must be ISO date).
    const block =
      new RegExp(
        `<url>[\\s\\S]*?<loc>${loc.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}</loc>[\\s\\S]*?</url>`,
      ).exec(xml)?.[0] ?? "";
    expect(block).toMatch(/<changefreq>/);
    const lastmod = /<lastmod>([^<]+)<\/lastmod>/.exec(block)?.[1];
    if (lastmod) expect(lastmod).toMatch(/^\d{4}-\d{2}-\d{2}/);

    const pageRes = await page.goto(r.path);
    expect(pageRes?.status()).toBe(200);
  }
});

test.afterAll(async () => {
  if (!REPORT_ROWS.length) return;
  const rows = REPORT_ROWS.map(
    (r) => `<tr>
      <td>${r.route}</td><td>${r.browser}</td><td>${r.status ?? "-"}</td>
      <td>${escapeHtml(r.title)}</td>
      <td>${r.hasDescription ? "✓" : "✗"}</td>
      <td>${r.hasFaqJsonLd ? "✓" : "✗"}</td>
      <td>${r.inSitemap ? "✓" : "✗"}</td>
      <td>${r.consoleErrors}</td>
    </tr>`,
  ).join("");
  const html = `<!doctype html><meta charset="utf-8"><title>ILWIR SEO Check</title>
<style>body{font:14px system-ui;padding:24px;background:#0b0b0d;color:#f5f5f7}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #2a2a2e;padding:8px;text-align:left}
th{background:#16161a}</style>
<h1>ILWIR SEO Landing Check</h1>
<p>Generated ${new Date().toISOString()}</p>
<table><thead><tr>
<th>Route</th><th>Browser</th><th>Status</th><th>Title</th>
<th>Description</th><th>FAQ JSON-LD</th><th>In sitemap</th><th>Console errors</th>
</tr></thead><tbody>${rows}</tbody></table>`;
  fs.writeFileSync(path.join(REPORT_DIR, "seo-check-report.html"), html);
  fs.writeFileSync(
    path.join(REPORT_DIR, "seo-check-report.json"),
    JSON.stringify(REPORT_ROWS, null, 2),
  );
});

function escapeHtml(s: string) {
  return s.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );
}
