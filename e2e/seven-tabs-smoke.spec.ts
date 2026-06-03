import { test, expect, request, type Page, type Response, type ConsoleMessage } from "@playwright/test";

const SUPABASE_URL = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? process.env.SUPABASE_PUBLISHABLE_KEY;
const EMAIL = process.env.TEST_EMAIL ?? process.env.NON_STAFF_E2E_EMAIL;
const PASSWORD = process.env.TEST_PASSWORD ?? process.env.NON_STAFF_E2E_PASSWORD;

const FATAL_PATTERNS = [
  /failed to fetch dynamically imported module/i,
  /row-level security/i,
  /permission denied/i,
  /unauthorized: no authorization header/i,
  /\[object response\]/i,
  /hydration failed/i,
  /minified react error/i,
];

const TAB_STOPS = [
  { label: "Home", path: "/", heading: /ILWIR Sports|Home|Tonight|Near you/i },
  { label: "Sessions", path: "/sessions", heading: /Sessions/i },
  { label: "Chats", path: "/chats", heading: /Chats|Search/i },
  { label: "Clubs", path: "/clubs", heading: /The Clubs/i },
  { label: "Deen", path: "/deen", heading: /Today's prayers|Deen|Dhikr/i },
  { label: "Store", path: "/store", heading: /Store/i },
  { label: "Profile", path: "/profile", heading: /ILWIR Sports|Identity|Level/i },
] as const;

async function seedSession(page: Page) {
  const api = await request.newContext({
    baseURL: SUPABASE_URL,
    extraHTTPHeaders: { apikey: SUPABASE_KEY! },
  });
  const res = await api.post("/auth/v1/token?grant_type=password", {
    data: { email: EMAIL, password: PASSWORD },
  });
  expect(res.ok(), `sign-in failed: ${await res.text()}`).toBeTruthy();
  const session = await res.json();
  const projectRef = new URL(SUPABASE_URL!).hostname.split(".")[0];
  const storageKey = `sb-${projectRef}-auth-token`;
  await page.addInitScript(
    ({ storageKey, session }) => {
      localStorage.setItem(storageKey, JSON.stringify(session));
    },
    { storageKey, session },
  );
}

function attachWorkflowGuards(page: Page) {
  const errors: string[] = [];
  const recordConsole = (msg: ConsoleMessage) => {
    const text = msg.text();
    if (msg.type() === "error" && FATAL_PATTERNS.some((re) => re.test(text))) errors.push(text);
  };
  const recordPageError = (err: Error) => {
    if (FATAL_PATTERNS.some((re) => re.test(err.message))) errors.push(err.message);
  };
  const recordResponse = (res: Response) => {
    const url = res.url();
    const backend = url.includes("/_serverFn/") || url.includes("/rest/v1/") || url.includes("/rpc/");
    if (!backend) return;
    if ([401, 403].includes(res.status())) errors.push(`${res.status()} ${url}`);
  };
  page.on("console", recordConsole);
  page.on("pageerror", recordPageError);
  page.on("response", recordResponse);
  return errors;
}

async function clickTab(page: Page, label: string, path: string) {
  const nav = page.locator("[data-bottom-nav]");
  await expect(nav).toBeVisible({ timeout: 15_000 });
  await nav.getByRole("link", { name: new RegExp(`^${label}`) }).click();
  await page.waitForURL((url) => url.pathname === path, { timeout: 15_000 });
}

async function exerciseTab(page: Page, label: string) {
  if (label === "Sessions") {
    await page.getByRole("button", { name: /Nearby Sessions/i }).click().catch(() => {});
    await page.getByRole("button", { name: /My Sessions/i }).click().catch(() => {});
    await page.getByRole("button", { name: /Hosting/i }).click().catch(() => {});
    await page.getByRole("button", { name: /History/i }).click().catch(() => {});
  } else if (label === "Chats") {
    await page.getByRole("button", { name: /^requests$/i }).click().catch(() => {});
    await page.getByRole("button", { name: /^chats$/i }).click().catch(() => {});
    await page.getByPlaceholder(/search/i).first().fill("test").catch(() => {});
  } else if (label === "Clubs") {
    await page.getByPlaceholder(/search the directory/i).fill("club").catch(() => {});
  } else if (label === "Deen") {
    await page.getByRole("button", { name: /settings/i }).click().catch(() => {});
    await page.keyboard.press("Escape").catch(() => {});
  } else if (label === "Store") {
    await page.getByPlaceholder(/search jerseys/i).fill("jersey").catch(() => {});
    await page.getByRole("button", { name: /Jerseys/i }).click().catch(() => {});
  }
}

test.describe("authenticated seven-tab smoke", () => {
  test.skip(!SUPABASE_URL || !SUPABASE_KEY || !EMAIL || !PASSWORD, "Missing E2E auth/backend env vars");

  test("clicks through all tabs without backend auth/RLS failures", async ({ page }) => {
    const errors = attachWorkflowGuards(page);
    await seedSession(page);
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await expect(page.locator("#main-content")).toBeVisible({ timeout: 15_000 });

    for (const tab of TAB_STOPS) {
      await clickTab(page, tab.label, tab.path);
      await expect(page.locator("body"), `${tab.label} rendered`).toContainText(tab.heading, { timeout: 15_000 });
      await exerciseTab(page, tab.label);
      await page.waitForTimeout(300);
    }

    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.locator("#main-content")).toBeVisible({ timeout: 15_000 });
    expect(errors, `fatal workflow errors:\n${errors.join("\n")}`).toEqual([]);
  });
});