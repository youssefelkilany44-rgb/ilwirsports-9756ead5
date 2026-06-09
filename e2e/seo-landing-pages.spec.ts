import { test, expect } from "@playwright/test";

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

for (const r of ROUTES) {
  test(`${r.path} renders SportLanding with proper SEO head`, async ({ page }) => {
    const resp = await page.goto(r.path);
    expect(resp?.status(), `${r.path} should return 200`).toBe(200);

    // Title + description
    await expect(page).toHaveTitle(r.title);
    const desc = await page
      .locator('head meta[name="description"]')
      .getAttribute("content");
    expect(desc ?? "").toMatch(r.description);

    // SportLanding hallmark — at least one h1, and the "Questions" FAQ section
    await expect(page.locator("h1")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Questions" })).toBeVisible();

    // JSON-LD FAQPage present in head
    const jsonLd = await page
      .locator('head script[type="application/ld+json"]')
      .allTextContents();
    const merged = jsonLd.join("\n");
    expect(merged).toMatch(/"@type":\s*"FAQPage"/);
    expect(merged).toMatch(/acceptedAnswer/);
  });
}

test("root JSON-LD Organization includes upgraded fields + sameAs", async ({ page }) => {
  await page.goto("/");
  const scripts = await page
    .locator('head script[type="application/ld+json"]')
    .allTextContents();
  const org = scripts
    .map((s) => {
      try { return JSON.parse(s); } catch { return null; }
    })
    .find((o) => {
      const t = o?.["@type"];
      return Array.isArray(t) ? t.includes("Organization") : t === "Organization";
    });

  expect(org, "Organization JSON-LD must exist").toBeTruthy();
  expect(org.name).toBe("ILWIR SPORTS");
  expect(org.legalName).toBe("KILANY (M) SDN BHD");
  expect(org.slogan).toBe("No Ego. Just ILWIR.");
  expect(Array.isArray(org.sameAs)).toBe(true);
  for (const host of ["instagram.com", "facebook.com", "tiktok.com", "youtube.com", "x.com"]) {
    expect(org.sameAs.some((u: string) => u.includes(host)), `sameAs missing ${host}`).toBe(true);
  }
  expect(org.areaServed?.length ?? 0).toBeGreaterThanOrEqual(4);
  expect(org.sport).toEqual(expect.arrayContaining(["Futsal", "Padel"]));
});

test("sitemap.xml lists all three new SEO landing pages and they return 200", async ({ page, request }) => {
  const res = await request.get("/sitemap.xml");
  expect(res.status()).toBe(200);
  const xml = await res.text();
  for (const r of ROUTES) {
    expect(xml).toContain(`<loc>https://ilwirsports.app${r.path}</loc>`);
    const pageRes = await page.goto(r.path);
    expect(pageRes?.status(), `${r.path} GET status`).toBe(200);
  }
});
