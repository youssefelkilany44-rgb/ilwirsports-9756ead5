import { describe, expect, it } from "vitest";
import { imgProps } from "@/lib/img";
import { readFileSync } from "node:fs";

const photo = "https://cdn.example.test/storage/v1/object/public/avatars/player.png";
describe("Spec 034: player avatar crop parity with payment receipt console", () => {
  it("requests contain for the entire uploaded portrait, not a provider default crop", () => {
    const src = imgProps(photo, { width: 140, height: 140, quality: 75, resize: "contain" });
    const first = new URL(String(src.src));
    expect(first.pathname).toContain("/storage/v1/render/image/public/avatars/");
    expect(first.searchParams.get("width")).toBe("140");
    expect(first.searchParams.get("height")).toBe("140");
    expect(first.searchParams.get("resize")).toBe("contain");
    const srcSet = String(src.srcSet);
    expect(srcSet).toContain("width=280");
    expect(srcSet).toContain("height=280");
    expect(srcSet).toContain("resize=contain");
  });
  it("leaves non-avatar storefront resize defaults untouched", () => {
    const ordinary = imgProps(photo, { width: 240, quality: 70 });
    expect(new URL(String(ordinary.src)).searchParams.has("resize")).toBe(false);
    expect(new URL(String(ordinary.src)).searchParams.has("height")).toBe(false);
  });
  it("does not rewrite external photos or the payment-console raw source", () => {
    const direct = imgProps("https://my.images.test/photo.jpg", { width: 100, height: 100, resize: "contain" });
    expect(direct.src).toBe("https://my.images.test/photo.jpg");
  });
  it("only the shared player-avatar requests the noncropping transform", () => {
    const player = readFileSync("src/components/identity/PlayerAvatar.tsx", "utf8");
    const payment = readFileSync("src/routes/sessions_.$sessionId.payments.tsx", "utf8");
    expect(player).toContain('resizeMode="contain"');
    expect(payment).toContain("className=\"h-full w-full object-cover\"");
  });
});
