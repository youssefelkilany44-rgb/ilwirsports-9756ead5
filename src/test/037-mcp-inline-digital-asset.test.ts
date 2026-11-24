import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { decodeInlineDigitalAsset, MAX_INLINE_DIGITAL_BYTES } from "@/lib/mcp/inline-digital-asset.server";

describe("Spec037 direct MCP digital asset bytes", () => {
  const pdf = Buffer.from("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF", "utf8");
  const body = pdf.toString("base64");

  it("accepts real PDF bytes with a matching SHA256", () => {
    const sha = createHash("sha256").update(pdf).digest("hex");
    const result = decodeInlineDigitalAsset("duas.pdf", body, sha);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.bytes.equals(pdf)).toBe(true);
      expect(result.mime).toBe("application/pdf");
      expect(result.sha256).toBe(sha);
    }
  });

  it("rejects URL/data URI instead of bytes", () => {
    expect(decodeInlineDigitalAsset("duas.pdf", "https://site.test/duas.pdf").ok).toBe(false);
    expect(decodeInlineDigitalAsset("duas.pdf", "data:application/pdf;base64," + body).ok).toBe(false);
  });

  it("rejects mislabeled executable or HTML content", () => {
    const result = decodeInlineDigitalAsset("duas.pdf", Buffer.from("<html>bad</html>").toString("base64"));
    expect(result.ok).toBe(false);
  });

  it("rejects unsupported file types", () => {
    expect(decodeInlineDigitalAsset("run.exe", body).ok).toBe(false);
  });

  it("refuses corrupt or noncanonical base64", () => {
    expect(decodeInlineDigitalAsset("duas.pdf", body.substring(0, body.length - 2) + "!!").ok).toBe(false);
    expect(decodeInlineDigitalAsset("duas.pdf", "").ok).toBe(false);
  });

  it("fails closed on checksum mismatch", () => {
    const result = decodeInlineDigitalAsset("duas.pdf", body, "0".repeat(64));
    expect(result).toMatchObject({ ok: false, code: "checksum_mismatch" });
  });

  it("rejects payloads over 4 MiB before decoding", () => {
    const huge = Buffer.alloc(MAX_INLINE_DIGITAL_BYTES + 1, 65).toString("base64");
    const result = decodeInlineDigitalAsset("duas.pdf", huge);
    expect(result).toMatchObject({ ok: false, code: "inline_too_large" });
  });

  it("rejects mistaken PNG bytes labeled PDF", () => {
    const png = Buffer.from("89504e470d0a1a0a", "hex");
    expect(decodeInlineDigitalAsset("duas.pdf", png.toString("base64")).ok).toBe(false);
  });
});
