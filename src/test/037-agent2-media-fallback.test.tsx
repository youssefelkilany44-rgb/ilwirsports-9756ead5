import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { safeProductMediaUrl } from "@/lib/store/admin-product-media";
import { AdminProductThumbnail } from "@/components/store/AdminProductThumbnail";
import { AdminProductMediaViewer } from "@/components/store/AdminProductMediaViewer";

const source = (p: string) => readFileSync("src/" + p, "utf8");

describe("Spec037 A29 merchant media fallback source / SSR contract", () => {
  it("rejects backslash relative-path traversal, invalid host and credential URLs", () => {
    for (const url of [
      "/\\evil.example/video",
      "https://trusted.example\\@evil.example/video",
      "http://",
      "https://user:password@host.example/image",
      "/media/\\/evil",
    ]) {
      expect(safeProductMediaUrl(url)).toBeNull();
    }
    expect(safeProductMediaUrl("/media/real-image.webp")).toBe("/media/real-image.webp");
  });

  it("reserves image size and renders an accessible static thumbnail without autoplay", () => {
    const html = renderToStaticMarkup(
      createElement(AdminProductThumbnail, { product: { thumb_url: "/image.webp" } }),
    );
    expect(html).toContain("/image.webp");
    expect(html).toContain('aria-hidden="true"');
    expect(html).not.toContain("<video");
    expect(source("components/store/AdminProductThumbnail.tsx")).toContain("onError");
  });

  it("read-only video viewer uses on-demand controls and has an error fallback", () => {
    const html = renderToStaticMarkup(
      createElement(AdminProductMediaViewer, {
        title: "Test jersey",
        thumbnailUrl: "/poster.webp",
        videoUrl: "/clip.mp4",
      }),
    );
    expect(html).toContain('preload="none"');
    expect(html).toContain("controls");
    expect(html).not.toContain("autoplay");
    const component = source("components/store/AdminProductMediaViewer.tsx");
    expect(component).toContain("onError");
    expect(component).toContain("Video preview could not be loaded");
    expect(component).toContain("Still image could not be loaded");
  });

  it("keeps Preview available without edit rights", () => {
    const page = source("routes/admin.store.products.tsx");
    expect(page).toContain("<AdminProductMediaViewer");
    expect(source("components/store/AdminProductMediaViewer.tsx")).toContain("Read-only preview");
    expect(page).toContain("Primary product actions");
  });
});
