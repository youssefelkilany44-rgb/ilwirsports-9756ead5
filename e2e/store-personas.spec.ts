/**
 * Phase-2 persona runner for the ILWIR store.
 *
 * Consumes the seeded manifest written by scripts/provision-store-personas.mjs
 * (.qa/store-personas.json) and drives the live storefront per persona,
 * asserting the cart math the manifest predicted — a cross-tier regression
 * guard for the "member discount shown but Total unchanged" bug.
 *
 * Prereqs (all provided by the seed step; nothing typed into a login form):
 *   1. npm run provision:store-personas -- --seed-cart      (writes the manifest)
 *   2. export the printed STORE_*_EMAIL / STORE_*_PASSWORD vars
 *   3. export VITE_SUPABASE_URL + VITE_SUPABASE_PUBLISHABLE_KEY (anon key)
 *   4. PLAYWRIGHT_BASE_URL=<app origin> bunx playwright test e2e/store-personas.spec.ts --project=chromium
 *
 * Auth uses the same programmatic token-grant + localStorage injection as
 * seven-tabs-smoke.spec.ts — the app's login form is never touched.
 */
import { test, expect, request, type Page } from "@playwright/test";
import { readFileSync, existsSync } from "node:fs";

const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL;
const SUPABASE_ANON =
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_PUBLISHABLE_KEY;
const MANIFEST_PATH = process.env.STORE_PERSONAS_MANIFEST ?? ".qa/store-personas.json";

const FATAL_PATTERNS = [
  /row-level security/i,
  /permission denied/i,
  /unauthorized: no authorization header/i,
  /\[object response\]/i,
  /hydration failed/i,
  /minified react error/i,
];

interface SeededCart {
  subtotal_cents: number;
  member_saved_cents: number;
  expected_total_cents: number;
}
interface PersonaEntry {
  persona: string;
  user_id: string | null;
  email: string | null;
  tier: string;
  role: string | null;
  seeded_cart?: SeededCart;
}

const LABEL_BY_PERSONA: Record<string, string> = {
  user: "STORE_USER",
  pro: "STORE_PRO",
  elite: "STORE_ELITE",
  admin: "STORE_ADMIN",
};

function loadManifest(): PersonaEntry[] {
  if (!existsSync(MANIFEST_PATH)) return [];
  try {
    return JSON.parse(readFileSync(MANIFEST_PATH, "utf8")) as PersonaEntry[];
  } catch {
    return [];
  }
}

function creds(persona: string): { email?: string; password?: string } {
  const label = LABEL_BY_PERSONA[persona];
  if (!label) return {};
  return {
    email: process.env[`${label}_EMAIL`],
    password: process.env[`${label}_PASSWORD`],
  };
}

async function seedSession(page: Page, email: string, password: string) {
  const api = await request.newContext({
    baseURL: SUPABASE_URL,
    extraHTTPHeaders: { apikey: SUPABASE_ANON! },
  });
  const res = await api.post("/auth/v1/token?grant_type=password", {
    data: { email, password },
  });
  expect(res.ok(), `sign-in failed for ${email}: ${await res.text()}`).toBeTruthy();
  const session = await res.json();
  const projectRef = new URL(SUPABASE_URL!).hostname.split(".")[0];
  const storageKey = `sb-${projectRef}-auth-token`;
  await page.addInitScript(
    ({ storageKey, session }) => localStorage.setItem(storageKey, JSON.stringify(session)),
    { storageKey, session },
  );
}

function watchFatal(page: Page, sink: string[]) {
  page.on("console", (m) => {
    if (m.type() === "error" && FATAL_PATTERNS.some((re) => re.test(m.text()))) sink.push(m.text());
  });
  page.on("pageerror", (e) => {
    if (FATAL_PATTERNS.some((re) => re.test(e.message))) sink.push(e.message);
  });
}

async function readCents(page: Page, testId: string, attr: string): Promise<number | null> {
  const el = page.getByTestId(testId);
  if ((await el.count()) === 0) return null;
  const raw = await el.first().getAttribute(attr);
  return raw == null ? null : Number(raw);
}

const manifest = loadManifest();

test.describe("store persona cart math", () => {
  test.skip(
    !SUPABASE_URL || !SUPABASE_ANON || manifest.length === 0,
    "Missing Supabase env or .qa/store-personas.json — run provision:store-personas -- --seed-cart first",
  );

  // GUEST — signed out, storefront must load with no fatal errors.
  test("guest: storefront loads signed out", async ({ page }) => {
    const fatals: string[] = [];
    watchFatal(page, fatals);
    await page.goto("/store", { waitUntil: "domcontentloaded" });
    await expect(page.locator("#main-content")).toBeVisible({ timeout: 15_000 });
    expect(fatals, `fatal errors: ${fatals.join(" | ")}`).toHaveLength(0);
  });

  for (const entry of manifest.filter((e) => e.persona !== "guest" && e.user_id)) {
    test(`${entry.persona} (${entry.tier}): cart total applies the member discount`, async ({
      page,
    }) => {
      const { email, password } = creds(entry.persona);
      test.skip(!email || !password, `Missing ${LABEL_BY_PERSONA[entry.persona]}_EMAIL/PASSWORD`);
      test.skip(!entry.seeded_cart, `${entry.persona} has no seeded cart (re-run with --seed-cart)`);

      const fatals: string[] = [];
      watchFatal(page, fatals);
      await seedSession(page, email!, password!);
      await page.goto("/cart", { waitUntil: "domcontentloaded" });

      // The Total must equal the manifest's prediction (subtotal − member saving).
      // This is the exact number the seed script computed from the trigger math.
      await expect(page.getByTestId("cart-total")).toBeVisible({ timeout: 15_000 });
      const totalCents = await readCents(page, "cart-total", "data-cents");
      expect(totalCents, "cart-total data-cents").toBe(entry.seeded_cart!.expected_total_cents);

      // Pro/Elite must ALSO show the savings row, and it must match the amount
      // subtracted from the total (the two can never diverge — same source var).
      if (entry.seeded_cart!.member_saved_cents > 0) {
        const savedCents = await readCents(page, "cart-member-savings", "data-saved-cents");
        expect(savedCents, "cart-member-savings data-saved-cents").toBe(
          entry.seeded_cart!.member_saved_cents,
        );
        expect(
          entry.seeded_cart!.subtotal_cents - savedCents!,
          "subtotal − shown saving === total",
        ).toBe(entry.seeded_cart!.expected_total_cents);
      }

      expect(fatals, `fatal errors: ${fatals.join(" | ")}`).toHaveLength(0);
    });
  }
});
