/**
 * Cinematic OG card for `/invite/<TOKEN>`.
 *
 * Renders a high-trust "signed invite" card without disclosing the
 * underlying session details (privacy: invites can be public links).
 * Signature is verified against the server secret before we render
 * branded copy — tampered tokens get a neutral fallback.
 */
import { createFileRoute } from "@tanstack/react-router";
import { parseInviteToken } from "@/lib/invite-tokens";
import { verifyInviteSignature } from "@/lib/invite-tokens.server";
import { withOgFallback, fallbackOgResponse } from "@/lib/og-fallback.server";

function escapeXml(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export const Route = createFileRoute("/api/public/og/invite/$code")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        // Hard-stop tampered/malformed codes with the neutral branded
        // fallback — never disclose verification internals.
        const parsed = parseInviteToken(params.code);
        if (!parsed) return fallbackOgResponse();

        return withOgFallback(
          async () => {
            let verified = false;
            try {
              verified = await verifyInviteSignature(parsed.code, parsed.signature);
            } catch {
              verified = false;
            }

            const headline = verified ? "A premium invite is waiting" : "Invite link";
            const sub = verified
              ? "Signed. Time-limited. Single-tap to accept."
              : "Open in ILWIR to verify.";
            const shown = parsed.code;

            return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0a1612"/><stop offset="100%" stop-color="#020604"/>
    </linearGradient>
    <radialGradient id="glow" cx="50%" cy="50%" r="60%">
      <stop offset="0%" stop-color="#10b981" stop-opacity="0.5"/><stop offset="100%" stop-color="#10b981" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <rect width="1200" height="630" fill="url(#glow)"/>
  <g font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif" fill="#f5f1e8" text-anchor="middle">
    <text x="600" y="160" font-size="22" letter-spacing="8" fill="#7fc8a9" font-weight="700">ILWIR · SIGNED INVITE</text>
    <g transform="translate(540, 200)">
      <rect width="120" height="120" rx="24" fill="none" stroke="#d4a24c" stroke-width="3"/>
      <text x="60" y="78" font-size="48" font-weight="800" fill="#d4a24c" text-anchor="middle">✓</text>
    </g>
    <text x="600" y="400" font-size="50" font-weight="800">${escapeXml(headline)}</text>
    <text x="600" y="460" font-size="26" fill="#cbd5d1">${escapeXml(sub)}</text>
    <text x="600" y="540" font-size="22" letter-spacing="6" fill="#d4a24c" font-weight="700">CODE · ${escapeXml(shown)}</text>
    <text x="600" y="600" font-size="16" letter-spacing="4" fill="#7fc8a9" font-weight="700">ILWIRSPORTS.APP</text>
  </g>
</svg>`;
          },
          { cacheControl: "public, max-age=120, s-maxage=300" },
        );
      },
    },
  },
});
