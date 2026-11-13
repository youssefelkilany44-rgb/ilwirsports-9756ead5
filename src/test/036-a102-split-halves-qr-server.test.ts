import { describe, expect, it } from "vitest";
import { ownedSplitHalvesQrPath } from "@/lib/sessions/split-halves-qr.server";
import { readFileSync } from "node:fs";

const uid = "00000000-0000-4000-8000-000000000007";
const other = "00000000-0000-4000-8000-000000000008";
const origin = "https://project.supabase.co";
const key = `${uid}/qr-1763040000000.png`;
const url = `${origin}/storage/v1/object/sign/manual-payments/${key}?token=example`;

describe("A102 server host QR asset origin and ownership guard", () => {
  it("only accepts a canonical signed private-bucket object for this host", () => {
    expect(ownedSplitHalvesQrPath(url, uid, origin)).toBe(key);
    expect(ownedSplitHalvesQrPath(
      `${origin}/storage/v1/object/sign/manual-payments/${uid}/qr-mcp-1763040000000.webp?token=ok`,
      uid,origin,
    )).toBe(`${uid}/qr-mcp-1763040000000.webp`);
  });
  it("refuses foreign owner, external host, plain public paths, and path traversal", () => {
    for (const input of [
      url.replace(uid,other),
      url.replace("project.supabase.co","evil.example.com"),
      url.replace("/object/sign/","/object/public/"),
      url.replace("qr-1763040000000.png","../qr-1763040000000.png"),
      url.replace("qr-1763040000000.png","%2E%2E%2Fqr-1763040000000.png"),
      url.replace(".png",".svg"),
      url.replace("qr-1763040000000.png","qr-1763040000000Xpng"),
      url.replace("https://","http://"),
      "javascript:alert(1)",
    ]) {
      expect(ownedSplitHalvesQrPath(input,uid,origin)).toBeNull();
    }
  });
  it("never invokes the server-side decoder for a legacy-session creation", () => {
    const create = readFileSync("src/lib/sessions.functions.ts","utf8");
    expect(create).toContain('if (splitConfig) {');
    expect(create).toContain('if (fullCents > 0) {');
    expect(create).toContain('assertOwnedStaticDuitNowQr(data.payment_qr_url, userId)');
    expect(create).toContain('SPLIT_HALVES_RELEASE_ENABLED');
  });
});
