import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Regression guard: every WhatsApp share entry point MUST go through
 * `openWhatsAppShare` (or `openExternal`) from `@/lib/external-open` and
 * MUST NOT navigate the preview iframe directly to `web.whatsapp.com`
 * (which sends `X-Frame-Options: DENY` and produces `ERR_BLOCKED_BY_RESPONSE`)
 * or call `window.open(whatsappUrl, ...)` / `window.location.href = whatsappUrl`
 * inline (those bypass the blocked-fallback toast).
 */
const SHARE_CALL_SITES = [
  "src/components/sessions/ShareSheet.tsx",
  "src/components/sessions/PlayerShareSheet.tsx",
  "src/routes/sessions_.$sessionId.host.tsx",
  "src/lib/invite-image.ts",
  // Phase E Task 2. The customer order card's "Inquire on WhatsApp".
  // Round 1: it shipped as a raw <a target="_blank"> on a custom scheme, which
  // bypassed this contract entirely; because this list is an allowlist rather
  // than a scan, nothing caught it.
  // Round 2: it was then routed through `openExternal` — which LADDERS and
  // TRACKS but has NO visibility watchdog and NO fallback (those are reached
  // only from `openWhatsAppShare` / `openWhatsAppChat`). In a webview that
  // accepts the navigation without handing off, it still failed silently. It
  // now calls `openWhatsAppChat`, and the dedicated test below requires that
  // helper specifically and forbids `openExternal` in this file.
  "src/components/orders/OrderActions.tsx",
];

describe("WhatsApp share — uses openWhatsAppShare, never raw iframe navigation", () => {
  for (const rel of SHARE_CALL_SITES) {
    it(`${rel} routes WhatsApp through external-open helpers`, () => {
      const src = readFileSync(join(process.cwd(), rel), "utf8");

      // Forbidden: hard-framed WhatsApp hosts anywhere in code (comments OK).
      // Both web.whatsapp.com and api.whatsapp.com send X-Frame-Options: DENY
      // and cause ERR_BLOCKED_BY_RESPONSE when rendered inside the preview
      // iframe / in-app webview. Call sites must hand off via openWhatsAppShare,
      // which routes through whatsapp:// / wa.me / a fresh tab only.
      const codeOnly = src.replace(/\/\/[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
      expect(
        codeOnly,
        `${rel} must not reference web.whatsapp.com directly — use openWhatsAppShare`,
      ).not.toMatch(/web\.whatsapp\.com/);
      expect(
        codeOnly,
        `${rel} must not reference api.whatsapp.com — it is X-Frame-Options: DENY and blocks in-app`,
      ).not.toMatch(/api\.whatsapp\.com/);

      // Forbidden: window.open(... whatsapp ...) or location.href = whatsapp URL.
      // (Skips checkout.tsx — that's a different vendor flow not covered here.)
      expect(
        codeOnly,
        `${rel} must not call window.open directly with a whatsapp URL — use openWhatsAppShare`,
      ).not.toMatch(/window\.open\s*\([^)]*whatsapp/i);
      expect(
        codeOnly,
        `${rel} must not assign location.href to a whatsapp URL — use openWhatsAppShare`,
      ).not.toMatch(/location\.href\s*=\s*[^;]*whatsapp/i);

      // Required: at least one call into an external-open WhatsApp/launch helper.
      // `openWhatsAppChat` (phone-addressed, same watchdog + fallback as the
      // share flow) joins the accepted set in Phase E Task 2 fix round 2; the
      // file that uses it is held to the stricter test below.
      expect(codeOnly, `${rel} should import from @/lib/external-open`).toMatch(
        /from\s+["']@\/lib\/external-open["']/,
      );
      expect(
        codeOnly,
        `${rel} should call openWhatsAppShare, openWhatsAppChat or openExternal`,
      ).toMatch(/openWhatsAppShare\s*\(|openWhatsAppChat\s*\(|openExternal\s*\(/);
    });
  }
});

/**
 * Phase E Task 2, fix round 2 — STRICTER than the generic loop above, for the
 * one call site that addresses a specific phone number.
 *
 * The generic check accepts `openExternal`, and that acceptance is exactly
 * how the round-1 fix passed while still failing silently: `openExternal` has
 * no visibility watchdog and no actionable fallback. An order inquiry must
 * reach `openWhatsAppChat`, which has both, and must not fall back to the
 * helper that has neither.
 */
describe("order inquiry — must use the launcher that has the watchdog", () => {
  const rel = "src/components/orders/OrderActions.tsx";
  const code = () =>
    readFileSync(join(process.cwd(), rel), "utf8")
      .replace(/\/\/[^\n]*/g, "")
      .replace(/\/\*[\s\S]*?\*\//g, "");

  it(`${rel} calls openWhatsAppChat`, () => {
    expect(code()).toMatch(/openWhatsAppChat\s*\(/);
  });

  it(`${rel} does NOT call openExternal (no watchdog, no fallback)`, () => {
    expect(code()).not.toMatch(/openExternal\s*\(/);
  });

  it(`${rel} does NOT render target="_blank" on the WhatsApp anchor`, () => {
    // The round-1 defect. With the click intercepted it would be inert, but it
    // is the shape that silently skips every helper if the handler regresses.
    expect(code()).not.toMatch(/target\s*=\s*["']_blank["']/);
  });
});
