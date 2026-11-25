/**
 * Locks the static-store WebP preference (perf fix: /store PNGs are ~2.5MB but
 * ship a ~300KB .webp sibling with 100% coverage). Prevents a regression back to
 * shipping the heavy PNGs, and keeps the scope tight so non-/store or Supabase
 * URLs are never rewritten (those are handled by the render endpoint).
 */
import { describe, expect, it } from "vitest";
import { preferStaticWebp, imgProps } from "@/lib/img";

describe("preferStaticWebp", () => {
  it("rewrites a local /store PNG to its .webp sibling", () => {
    expect(preferStaticWebp("/store/ilwir-home-kit/signal-jersey.png")).toBe(
      "/store/ilwir-home-kit/signal-jersey.webp",
    );
  });

  it("preserves query/hash when rewriting", () => {
    expect(preferStaticWebp("/store/x/a.png?v=2")).toBe("/store/x/a.webp?v=2");
    expect(preferStaticWebp("/store/x/a.png#frag")).toBe("/store/x/a.webp#frag");
  });

  it("also rewrites an absolute production /store URL", () => {
    expect(preferStaticWebp("https://ilwirsports.app/store/k/signal-jersey.png")).toBe(
      "https://ilwirsports.app/store/k/signal-jersey.webp",
    );
  });

  it("leaves non-/store local PNGs untouched (no verified sibling)", () => {
    expect(preferStaticWebp("/assets/ilwir-app-icon-source.png")).toBe(
      "/assets/ilwir-app-icon-source.png",
    );
  });

  it("leaves Supabase storage URLs to the render endpoint", () => {
    const u = "https://x.supabase.co/storage/v1/object/public/store/a.png";
    expect(preferStaticWebp(u)).toBe(u);
  });

  it("leaves already-webp and non-png URLs untouched", () => {
    expect(preferStaticWebp("/store/x/a.webp")).toBe("/store/x/a.webp");
    expect(preferStaticWebp("/store/x/a.jpg")).toBe("/store/x/a.jpg");
  });

  it("requests both artwork dimensions at every DPR rather than width alone", () => {
    const props = imgProps("https://x.supabase.co/storage/v1/object/public/store/a.webp", { width: 640, height: 800, resize: "contain" });
    expect(props.src).toContain("width=640&height=800");
    expect(props.srcSet).toContain("width=1280&height=1600");
    expect(props.srcSet).toContain("resize=contain");
  });
  it("imgProps emits the webp src for a static /store PNG", () => {
    expect(imgProps("/store/ilwir-home-kit/signal-jersey.png").src).toBe(
      "/store/ilwir-home-kit/signal-jersey.webp",
    );
  });
});
