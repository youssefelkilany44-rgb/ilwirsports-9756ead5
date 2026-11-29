// @vitest-environment node
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  canPreviewInDigitalReader,
  isSafeReaderUrl,
} from "@/components/store/DigitalReaderModal";

const ROOT = resolve(process.cwd());

describe("R153 — Wave C: Kindle-Inspired Digital Reader (R119-01) & In-App Order Email Composer (R120-04)", () => {
  it("R119-01: allowlists safe reader URLs & blocks javascript:/data: schemes", () => {
    expect(isSafeReaderUrl("/api/store/download/abc?token=123")).toBe(true);
    expect(isSafeReaderUrl("https://ilwirsports.app/files/guide.pdf")).toBe(true);
    expect(isSafeReaderUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeReaderUrl("data:text/html,<script>alert(1)</script>")).toBe(false);
    expect(isSafeReaderUrl("")).toBe(false);

    expect(canPreviewInDigitalReader("pdf", "/api/store/download/abc")).toBe(true);
    expect(canPreviewInDigitalReader("ebook", "https://ilwirsports.app/book.pdf")).toBe(true);
    expect(canPreviewInDigitalReader("license_code", "https://ilwirsports.app/x")).toBe(false);
  });

  it("R119-01: mounts DigitalReaderModal and Read button inside DigitalDeliveryCard", () => {
    const cardSrc = readFileSync(
      resolve(ROOT, "src/components/store/DigitalDeliveryCard.tsx"),
      "utf8",
    );
    const readerSrc = readFileSync(
      resolve(ROOT, "src/components/store/DigitalReaderModal.tsx"),
      "utf8",
    );
    expect(cardSrc).toContain("DigitalReaderModal");
    expect(cardSrc).toContain("canPreviewInDigitalReader");
    expect(cardSrc).toContain("digital-read-btn-");
    expect(readerSrc).toContain('sandbox="allow-same-origin"');
    expect(readerSrc).toContain("reader-theme-");
    expect(readerSrc).toContain("Does not use download quota");
  });

  it("R120-04: replaces personal mailto link with in-app OrderEmailComposerModal on admin order detail", () => {
    const adminOrderSrc = readFileSync(
      resolve(ROOT, "src/routes/admin.orders.$id.tsx"),
      "utf8",
    );
    const composerSrc = readFileSync(
      resolve(ROOT, "src/components/admin/OrderEmailComposerModal.tsx"),
      "utf8",
    );
    expect(adminOrderSrc).toContain("OrderEmailComposerModal");
    expect(adminOrderSrc).toContain('data-testid="admin-order-email-composer-btn"');
    expect(adminOrderSrc).not.toContain('href={mailtoLink(o.guest_email, o.id)');
    expect(composerSrc).toContain("Verified ILWIR System Sender");
    expect(composerSrc).toContain("order-email-preview");
    expect(composerSrc).toContain("Send Official Receipt");
  });
});
