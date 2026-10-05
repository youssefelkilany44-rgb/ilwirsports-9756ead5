/**
 * Pre-launch hardening (Phase D, 2026-10-05) — admin store product editor.
 *
 * D-01 blank SKU -> null (client + server) and friendly unique-SKU copy.
 * D-02 default alt at upload + editable alt input per gallery image.
 * D-03 refused save is toasted (not thrown into the ErrorBoundary).
 * F-007 a new unpublished product is written as status='draft'.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  SKU_CONFLICT_MESSAGE,
  defaultImageAlt,
  isSkuConflictError,
  markErrorToasted,
  newProductDraftVisibility,
  normalizeSku,
  normalizeVariantSku,
  productSaveErrorMessage,
  resolveImageAlt,
  variantErrorMessage,
  wasErrorToasted,
} from "@/lib/store-product-editor";
import { evaluatePublishReadiness } from "@/lib/store-product-truth";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

afterEach(() => cleanup());

describe("D-01 SKU normalisation", () => {
  it("turns blank / whitespace / non-string SKUs into null", () => {
    expect(normalizeSku("")).toBeNull();
    expect(normalizeSku("   ")).toBeNull();
    expect(normalizeSku("\t\n")).toBeNull();
    expect(normalizeSku(undefined)).toBeNull();
    expect(normalizeSku(null)).toBeNull();
    expect(normalizeSku(42)).toBeNull();
  });

  it("trims a real SKU", () => {
    expect(normalizeSku("  ILW-001 ")).toBe("ILW-001");
  });

  it("two blank-SKU variants no longer share the same non-null SKU", () => {
    const a = normalizeVariantSku({ size: "M", sku: "" });
    const b = normalizeVariantSku({ size: "L", sku: "  " });
    expect(a.sku).toBeNull();
    expect(b.sku).toBeNull();
    expect(a.size).toBe("M");
  });

  it("recognises the unique-SKU violation and maps it to friendly copy", () => {
    const pg = {
      code: "23505",
      message: 'duplicate key value violates unique constraint "product_variants_sku_key"',
      details: "Key (sku)=(ILW-001) already exists.",
    };
    expect(isSkuConflictError(pg)).toBe(true);
    expect(isSkuConflictError(new Error(pg.message))).toBe(true);
    expect(isSkuConflictError(new Error(SKU_CONFLICT_MESSAGE))).toBe(true);
    expect(variantErrorMessage(pg)).toBe("That SKU is already used by another variant");
  });

  it("does not misclassify other errors", () => {
    expect(isSkuConflictError(new Error("GTIN must contain 8-14 digits"))).toBe(false);
    expect(isSkuConflictError({ code: "23505", message: "products_slug_key" })).toBe(false);
    expect(variantErrorMessage(new Error("GTIN must contain 8-14 digits"))).toBe(
      "GTIN must contain 8-14 digits",
    );
    expect(variantErrorMessage(undefined)).toMatch(/Couldn't save the variant/);
  });

  it("server write paths normalise the SKU and map the conflict", () => {
    const admin = read("src/lib/admin.functions.ts");
    expect(admin).toMatch(/normalizeVariantSku\(\{ \.\.\.data \}\)/);
    expect(admin).toContain("throw new Error(SKU_CONFLICT_MESSAGE)");
    const authority = read("src/lib/store/product-authority.server.ts");
    expect(authority).toContain("row.sku = normalizeSku(row.sku)");
    const details = read("src/routes/admin.store.products/-product-details.tsx");
    expect(details).toContain("sku: normalizeSku(v.sku)");
  });
});

describe("D-02 image alt text", () => {
  it("defaults to '<title> — image N'", () => {
    expect(defaultImageAlt("Obsidian Energy Jersey", 2)).toBe("Obsidian Energy Jersey — image 2");
    expect(defaultImageAlt("  Spaced   title ", 1)).toBe("Spaced title — image 1");
  });

  it("falls back when there is no title and clamps the index", () => {
    expect(defaultImageAlt("", 3)).toBe("Product image 3");
    expect(defaultImageAlt(null, 0)).toBe("Product image 1");
  });

  it("stays within the 200-char server limit", () => {
    expect(defaultImageAlt("x".repeat(500), 12).length).toBeLessThanOrEqual(200);
  });

  it("keeps an authored alt and only defaults when empty", () => {
    expect(resolveImageAlt("Back view", "T", 1)).toBe("Back view");
    expect(resolveImageAlt("  ", "T", 4)).toBe("T — image 4");
    expect(resolveImageAlt(null, "T", 1)).toBe("T — image 1");
  });

  it("a defaulted upload clears missing_alt (the readiness rule is kept)", () => {
    const base = {
      title: "Obsidian Energy Jersey",
      slug: "obsidian",
      description: "x".repeat(60),
      price_cents: 1000,
      product_kind: "physical",
      product_variants: [{ size: "M", stock: 1, price_cents: 1000 }],
    };
    expect(
      evaluatePublishReadiness({
        ...base,
        product_images: [{ url: "https://cdn.example.com/a.webp", alt: "" }],
      }).reasons,
    ).toContain("missing_alt");
    expect(
      evaluatePublishReadiness({
        ...base,
        product_images: [
          { url: "https://cdn.example.com/a.webp", alt: defaultImageAlt(base.title, 1) },
        ],
      }).reasons,
    ).not.toContain("missing_alt");
  });

  it("upload + server paths set alt", () => {
    const details = read("src/routes/admin.store.products/-product-details.tsx");
    expect(details).toContain("alt: defaultImageAlt(product.title, n)");
    const admin = read("src/lib/admin.functions.ts");
    expect(admin).toContain("row.alt = resolveImageAlt(null,");
  });
});

// The editor imports server functions; stub them so the alt input renders alone.
vi.mock("@/lib/admin.functions", () => ({}));
vi.mock("@/components/admin/StoreImageDrop", () => ({ StoreImageDrop: () => null }));
vi.mock("@/components/admin/StoreVideoDrop", () => ({ StoreVideoDrop: () => null }));
vi.mock("@/components/store/ProductVideo", () => ({ ProductVideo: () => null }));

describe("D-02 ImageAltInput", () => {
  it("saves an edited alt on blur, and not when unchanged", async () => {
    const { ImageAltInput } = await import("@/routes/admin.store.products/-product-details");
    const onSave = vi.fn();
    render(
      <ImageAltInput imageId="img1" index={1} savedAlt="Front" pending={false} onSave={onSave} />,
    );
    const input = screen.getByTestId("image-alt-img1") as HTMLInputElement;
    fireEvent.blur(input);
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: "Front view, black jersey" } });
    fireEvent.blur(input);
    expect(onSave).toHaveBeenCalledWith("Front view, black jersey");
  });

  it("flags an empty alt as invalid", async () => {
    const { ImageAltInput } = await import("@/routes/admin.store.products/-product-details");
    render(<ImageAltInput imageId="img2" index={2} savedAlt="" pending={false} onSave={vi.fn()} />);
    expect(screen.getByTestId("image-alt-img2").getAttribute("aria-invalid")).toBe("true");
  });
});

describe("D-03 refused save is handled, not thrown into the ErrorBoundary", () => {
  it("marks toasted errors so the dialog does not toast twice", () => {
    const e = new Error("Can't publish product: Attach at least one image.");
    expect(wasErrorToasted(e)).toBe(false);
    expect(markErrorToasted(e)).toBe(e);
    expect(wasErrorToasted(e)).toBe(true);
    expect(wasErrorToasted(undefined)).toBe(false);
    expect(productSaveErrorMessage(e)).toBe(e.message);
    expect(productSaveErrorMessage({})).toMatch(/Couldn't save the product/);
  });

  it("page wires onSave through a catching handler and opts out of throwOnError", () => {
    const page = read("src/routes/admin.store.products.tsx");
    expect(page).not.toMatch(/onSave=\{\(v\) => save\.mutateAsync\(v\)\}/);
    expect(page).toContain("onSave={handleSave}");
    expect(page).toMatch(/catch \(e\) \{\s*toast\.error\(productSaveErrorMessage\(e\)\)/);
    const mutations = page.match(/useMutation\(\{/g)?.length ?? 0;
    const optOuts = page.match(/throwOnError: false/g)?.length ?? 0;
    expect(optOuts).toBeGreaterThanOrEqual(mutations);
    const details = read("src/routes/admin.store.products/-product-details.tsx");
    expect((details.match(/throwOnError: false/g)?.length ?? 0)).toBeGreaterThanOrEqual(
      details.match(/useMutation\(\{/g)?.length ?? 0,
    );
  });

  it("dialog guards double submit and has no mojibake", () => {
    const dialog = read("src/routes/admin.store.products/-product-dialog.tsx");
    expect(dialog).toContain("if (submittingRef.current) return;");
    expect(dialog).toContain("wasErrorToasted(e)");
    expect(dialog).not.toMatch(/â€|Â·|âœ/);
  });
});

describe("F-007 new unpublished product is a draft", () => {
  it("returns the draft visibility patch only for a new, non-publishing save", () => {
    expect(newProductDraftVisibility({ existed: false, isPublishing: false })).toEqual({
      is_active: false,
      status: "draft",
      catalog_visible: false,
    });
    expect(newProductDraftVisibility({ existed: true, isPublishing: false })).toBeNull();
    expect(newProductDraftVisibility({ existed: false, isPublishing: true })).toBeNull();
  });

  it("upsertProduct applies it and the enum allows 'draft'", () => {
    const admin = read("src/lib/admin.functions.ts");
    expect(admin).toContain("newProductDraftVisibility({");
    const enumSql = read(
      "supabase/migrations/20260514061054_091672c5-fc96-42da-acdc-b1ce9932f3b0.sql",
    );
    expect(enumSql).toMatch(/store_entity_status AS ENUM \('draft'/);
  });
});
