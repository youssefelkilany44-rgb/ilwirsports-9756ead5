/**
 * E2E: admin redirect-chain snapshot.
 *
 * Hits every admin route as an unauthenticated HTTP client and asserts
 * the exact (status, location) pair. This is the "snapshot" — if any
 * admin route ever stops redirecting unauthenticated visitors to
 * /admin/login (or starts redirecting to the user-facing /login), this
 * suite fails immediately with a clear diff.
 *
 * The snapshot is intentionally inline so a regression shows up in the
 * git diff of this file — no opaque .snap file to silently update.
 */
import { test, expect } from "@playwright/test";
import { attachRedirectLogOnFailure } from "./_helpers/auth-redirect-log";

test.afterEach(attachRedirectLogOnFailure);

interface ExpectedHop {
  path: string;
  status: number;
  location: string | null;
}

// Single-hop expectations. Each path is requested with redirects
// disabled; the response must exactly match.
const SNAPSHOT: ExpectedHop[] = [
  { path: "/admin", status: 307, location: "/admin/login" },
  { path: "/admin/login", status: 200, location: null },
  { path: "/admin/forgot-password", status: 200, location: null },
  { path: "/admin/reset-password", status: 200, location: null },
  { path: "/admin/support", status: 307, location: "/admin/login" },
  { path: "/admin/diagnostics", status: 307, location: "/admin/login" },
  { path: "/admin/payments", status: 307, location: "/admin/login" },
  { path: "/admin/payments-health", status: 307, location: "/admin/login" },
  { path: "/admin/qr", status: 307, location: "/admin/login" },
  { path: "/admin/notifications", status: 307, location: "/admin/login" },
  { path: "/admin/notifications/campaigns", status: 307, location: "/admin/login" },
  { path: "/admin/notifications/monitoring", status: 307, location: "/admin/login" },
];

test.describe("admin redirect chain — HTTP snapshot", () => {
  for (const hop of SNAPSHOT) {
    test(`unauth ${hop.path} -> ${hop.status}${hop.location ? " " + hop.location : ""}`, async ({
      request,
    }) => {
      const res = await request.get(hop.path, { maxRedirects: 0 });
      expect(res.status(), `unexpected status for ${hop.path}`).toBe(hop.status);
      const loc = res.headers()["location"] ?? null;
      expect(loc, `unexpected redirect target for ${hop.path}`).toBe(
        hop.location,
      );
      // Hard rule: no admin route may ever redirect to /login.
      if (loc) {
        expect(loc, `${hop.path} redirected to user-facing /login`).not.toMatch(
          /^\/login(\/|\?|$)/,
        );
      }
    });
  }

  test("full chain follows in one hop and lands on /admin/login or stays put", async ({
    request,
  }) => {
    for (const hop of SNAPSHOT) {
      const res = await request.get(hop.path); // follow redirects
      // Final URL must be either the page itself (200) or /admin/login.
      const finalPath = new URL(res.url()).pathname;
      expect(
        finalPath === hop.path || finalPath === "/admin/login",
        `${hop.path} chain ended at ${finalPath}`,
      ).toBe(true);
      expect(finalPath, `${hop.path} chain bounced through /login`).not.toMatch(
        /^\/login(\/|$)/,
      );
    }
  });

  test("multi-hop chain: every intermediate status + Location matches the expected flow", async ({
    request,
  }) => {
    for (const hop of SNAPSHOT) {
      const chain: { url: string; status: number; location: string | null }[] = [];
      let url = new URL(hop.path, "http://localhost:8080").toString();
      // Cap the manual follow at MAX_REDIRECT_HOPS so a runaway loop
      // fails the test instead of hanging forever.
      const MAX_HOPS = 10;
      for (let i = 0; i <= MAX_HOPS; i++) {
        const res = await request.get(url, { maxRedirects: 0 });
        const loc = res.headers()["location"] ?? null;
        chain.push({ url: new URL(url).pathname, status: res.status(), location: loc });
        if (!loc) break;
        if (i === MAX_HOPS) {
          throw new Error(
            `redirect loop for ${hop.path}: ${chain
              .map((h) => `${h.url}(${h.status}->${h.location ?? "·"})`)
              .join(" → ")}`,
          );
        }
        url = new URL(loc, url).toString();
        // No intermediate hop may ever be the user-facing /login.
        const nextPath = new URL(url).pathname;
        expect(
          nextPath,
          `${hop.path} chain bounced through /login: ${chain
            .map((h) => h.url)
            .join(" → ")} → ${nextPath}`,
        ).not.toMatch(/^\/login(\/|\?|$)/);
      }

      // First hop must match the inline snapshot exactly.
      expect(chain[0].status, `${hop.path} first-hop status`).toBe(hop.status);
      expect(chain[0].location, `${hop.path} first-hop Location`).toBe(
        hop.location,
      );

      // Final hop must be a 2xx terminal response.
      const last = chain[chain.length - 1];
      expect(
        last.status,
        `${hop.path} terminal status (chain: ${chain
          .map((h) => `${h.url}(${h.status})`)
          .join(" → ")})`,
      ).toBeGreaterThanOrEqual(200);
      expect(last.status).toBeLessThan(300);
      expect(last.location).toBeNull();

      // Hop count: at most 2 (initial + one redirect to /admin/login).
      expect(
        chain.length,
        `${hop.path} took ${chain.length} hops: ${chain
          .map((h) => h.url)
          .join(" → ")}`,
      ).toBeLessThanOrEqual(2);
    }
  });
});
