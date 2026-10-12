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
  // Phase E Task 2, review round 1 (IMPORTANT A). The customer order card's
  // "Inquire on WhatsApp" shipped as a raw <a target="_blank"> on a custom
  // scheme, which bypassed this contract entirely — and because this list is
  // an allowlist rather than a scan, nothing caught it. Off-app that is a dead
  // control: no scheme-denial toast, no copy-and-paste fallback, just a blank
  // tab. Listed here so the next person cannot regress it silently.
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

      // Required: at least one openWhatsAppShare or openExternal call paired with the share helper.
      expect(codeOnly, `${rel} should import from @/lib/external-open`).toMatch(
        /from\s+["']@\/lib\/external-open["']/,
      );
      expect(codeOnly, `${rel} should call openWhatsAppShare or openExternal`).toMatch(
        /openWhatsAppShare\s*\(|openExternal\s*\(/,
      );
    });
  }
});
