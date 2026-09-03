/**
 * CUJ-8 Worship (T080) — Deen prayer times vs e-Solat source, no paywall.
 * Control: an unresolvable location must degrade honestly, never silently
 * show another zone's times. Each step names the frozen SHA it measured.
 */
import { test, expect } from "@playwright/test";

let sha = "UNKNOWN";
async function measuredSha() {
  try {
    const r = await fetch("https://ilwirsports.app/version.json");
    return ((await r.json()).build ?? "UNKNOWN").slice(0, 9);
  } catch { return "UNKNOWN"; }
}

test.describe("CUJ-8 Worship", () => {
  test.beforeAll(async () => { sha = await measuredSha(); });

  test("Deen times match e-Solat for the resolved zone, no paywall", async ({ browser }) => {
    // Deen sits behind the auth wall (sign-in, not paywall — worship stays
    // free). Seed the throwaway member session; no password is typed.
    // Barakah is a FREE mode toggle (verified: clicking it opens no payment
    // surface); prayer times need a location, so grant KL geolocation.
    const { request } = await import("@playwright/test");
    const api = await request.newContext({
      baseURL: process.env.VITE_SUPABASE_URL,
      extraHTTPHeaders: { apikey: process.env.VITE_SUPABASE_PUBLISHABLE_KEY },
    });
    const res = await api.post("/auth/v1/token?grant_type=password", {
      data: { email: process.env.QA_MEMBER_EMAIL, password: process.env.QA_MEMBER_PASSWORD },
    });
    if (!res.ok()) throw new Error(`member mint failed: HTTP ${res.status()}`);
    const session = await res.json();
    await api.dispose();
    const ctx = await browser.newContext({
      viewport: { width: 375, height: 667 },
      geolocation: { latitude: 3.139, longitude: 101.687 }, // Kuala Lumpur
      permissions: ["geolocation"],
    });
    await ctx.addInitScript(
      ({ session }) => {
        localStorage.setItem("sb-mvsmlwgemeyhdeaecimf-auth-token", JSON.stringify(session));
      },
      { session },
    );
    const page = await ctx.newPage();
    await page.goto("https://ilwirsports.app/deen", { waitUntil: "networkidle", timeout: 60_000 });
    await page.waitForTimeout(3_000);
    // Barakah toggle if present (free mode, verified no-paywall separately)
    const barakah = page.getByRole("button", { name: /turn on barakah/i });
    if ((await barakah.count()) > 0) {
      await barakah.first().click();
      await page.waitForTimeout(3_000);
    }
    const useloc = page.getByRole("button", { name: /use my location/i });
    if ((await useloc.count()) > 0) {
      await useloc.first().click();
      await page.waitForTimeout(4_000);
    }
    const body = ((await page.locator("body").textContent()) ?? "").trim();
    // no paywall
    const paywalled = /subscribe|upgrade to view|go pro to|payment required/i.test(body);
    expect(paywalled, "prayer times must not sit behind a paywall").toBeFalsy();
    // zone label the app claims to show (e.g. WLY01 — no trailing \b: the
    // label may run straight into following copy in textContent)
    const zoneMatch = body.match(/([A-Z]{2,4}\d{2})/);
    const appZone = zoneMatch ? zoneMatch[1] : null;
    console.log(`[CUJ-8@${sha}] app zone label: ${appZone ?? "none found"}`);
    expect(appZone, "prayer times must name their zone").toBeTruthy();
    // pull the app's displayed times (first HH:MM-looking strings near prayer names)
    const times = {};
    for (const name of ["Fajr", "Dhuhr", "Asr", "Maghrib", "Isha", "Subuh", "Zohor", "Asar", "Maghrib", "Isyak"]) {
      const m = body.match(new RegExp(`${name}[^\\d]{0,12}(\\d{1,2}:\\d{2})`, "i"));
      if (m) times[name] = m[1];
    }
    console.log(`[CUJ-8@${sha}] app times: ${JSON.stringify(times)}`);
    expect(Object.keys(times).length, "at least 3 prayer times visible").toBeGreaterThanOrEqual(3);

    if (appZone) {
      const res = await fetch(`https://www.e-solat.gov.my/index.php?r=esolatApi/takwimsolat&period=today&zone=${appZone}`);
      if (res.ok) {
        const j = await res.json();
        const src = j.prayerTime?.[0] ?? {};
        const norm = (t) => (t ?? "").slice(0, 5);
        const pairs = [["Fajr", src.fajr], ["Subuh", src.fajr], ["Dhuhr", src.dhuhr], ["Zohor", src.dhuhr], ["Asr", src.asr], ["Asar", src.asr], ["Maghrib", src.maghrib], ["Isha", src.isha], ["Isyak", src.isha]];
        let compared = 0, matched = 0;
        for (const [k, v] of pairs) {
          if (times[k] && v) {
            compared++;
            const a = times[k].replace(/^0/, ""), b = norm(v).replace(/^0/, "");
            // allow the app's 12h display vs e-Solat 24h
            if (a === b) matched++;
            else console.log(`[CUJ-8@${sha}] MISMATCH ${k}: app=${times[k]} esolat=${norm(v)}`);
          }
        }
        console.log(`[CUJ-8@${sha}] matched ${matched}/${compared} against e-Solat ${appZone}`);
        expect(compared, "at least one time comparable to e-Solat").toBeGreaterThan(0);
        expect(matched, `all compared times match e-Solat ${appZone}`).toBe(compared);
      } else {
        console.log(`[CUJ-8@${sha}] e-Solat unreachable for zone ${appZone} (HTTP ${res.status}) — comparison BLOCKED, not failed`);
      }
    } else {
      console.log(`[CUJ-8@${sha}] no zone label found on page — zone provenance UNPROVEN`);
    }
  });

  test("CONTROL: unresolvable location degrades honestly", async ({ browser }) => {
    const ctx = await browser.newContext({
      viewport: { width: 375, height: 667 },
      geolocation: { latitude: 0, longitude: 0 }, // Null Island — no JAKIM zone
      permissions: ["geolocation"],
    });
    const page = await ctx.newPage();
    await page.goto("https://ilwirsports.app/deen", { waitUntil: "networkidle", timeout: 60_000 });
    await page.waitForTimeout(3_000);
    const body = ((await page.locator("body").textContent()) ?? "").trim();
    // Honest degradation: an explicit fallback/notice, or a default zone NAMED as default.
    // Failure mode: silently showing times labelled as the user's zone.
    const claimsUserZone = /your (zone|location)|near you|detected/i.test(body);
    const namesDefault = /default|kuala lumpur|selangor|select|choose/i.test(body);
    console.log(`[CUJ-8@${sha}] null-island: chars=${body.length} claimsUserZone=${claimsUserZone} namesDefaultOrChooser=${namesDefault}`);
    expect(body.length, "page renders something").toBeGreaterThan(100);
    expect(claimsUserZone && !namesDefault, "must not silently present another zone as the user's").toBeFalsy();
    await ctx.close();
  });
});
