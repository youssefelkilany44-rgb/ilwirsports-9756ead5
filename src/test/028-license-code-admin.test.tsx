import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { evaluatePublishReadiness } from "@/lib/store-product-truth";
import { mergeLicenseCodeProductMetadata } from "@/routes/admin.store.products/-license-code-metadata";

const addLicenseCodes = vi.hoisted(() => vi.fn());

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/admin.functions", () => ({ addLicenseCodes }));

import { LicenseCodePanel } from "@/routes/admin.store.products/-license-code-panel";

const PRODUCT_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const CODE_PANEL_SOURCE = readFileSync(
  resolve(process.cwd(), "src/routes/admin.store.products/-license-code-panel.tsx"),
  "utf8",
);
const PRODUCT_DIALOG_SOURCE = readFileSync(
  resolve(process.cwd(), "src/routes/admin.store.products/-product-dialog.tsx"),
  "utf8",
);

beforeEach(() => addLicenseCodes.mockReset());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("R028 license-code stock admin", () => {
  it("trims lines, drops blanks, reports actual add and duplicate counts, then clears confirmed input", async () => {
    const user = userEvent.setup();
    addLicenseCodes.mockResolvedValue({ added: 2, duplicates: 1 });
    render(<LicenseCodePanel productId={PRODUCT_ID} />);

    const textarea = screen.getByRole("textbox", { name: /license codes, one per line/i });
    fireEvent.change(textarea, { target: { value: "  CODE-A  \n\nCODE-A\n CODE-B \n" } });
    await user.click(screen.getByRole("button", { name: "Add codes" }));

    expect(addLicenseCodes).toHaveBeenCalledWith({
      data: { product_id: PRODUCT_ID, codes: ["CODE-A", "CODE-A", "CODE-B"] },
    });
    expect(await screen.findByRole("status")).toHaveTextContent(
      "2 codes were added; 1 duplicate was already stocked.",
    );
    expect(textarea).toHaveValue("");
  });

  it("disables input and submit while the stock request is pending", async () => {
    let resolveRequest!: (value: { added: number; duplicates: number }) => void;
    addLicenseCodes.mockImplementation(
      () => new Promise<{ added: number; duplicates: number }>((resolve) => { resolveRequest = resolve; }),
    );
    render(<LicenseCodePanel productId={PRODUCT_ID} />);

    const textarea = screen.getByRole("textbox", { name: /license codes, one per line/i });
    fireEvent.change(textarea, { target: { value: "CODE-A" } });
    const submit = screen.getByRole("button", { name: "Add codes" });
    act(() => {
      textarea.closest("form")!.dispatchEvent(
        new Event("submit", { bubbles: true, cancelable: true }),
      );
    });

    expect(addLicenseCodes).toHaveBeenCalledTimes(1);
    expect(submit).toBeDisabled();
    expect(textarea).toBeDisabled();
    await act(async () => {
      resolveRequest({ added: 1, duplicates: 0 });
    });
    expect(await screen.findByText("1 code was added; 0 duplicates were already stocked.")).toBeTruthy();
  });

  it("keeps the raw batch for a safe manual retry and does not surface server text", async () => {
    const user = userEvent.setup();
    const consoleSpies = [
      vi.spyOn(console, "log").mockImplementation(() => {}),
      vi.spyOn(console, "warn").mockImplementation(() => {}),
      vi.spyOn(console, "error").mockImplementation(() => {}),
    ];
    addLicenseCodes
      .mockRejectedValueOnce(new Error("database error echoed PRIVATE-CODE-777"))
      .mockResolvedValueOnce({ added: 1, duplicates: 0 });
    render(<LicenseCodePanel productId={PRODUCT_ID} />);

    const textarea = screen.getByRole("textbox", { name: /license codes, one per line/i });
    fireEvent.change(textarea, { target: { value: "PRIVATE-CODE-777" } });
    await user.click(screen.getByRole("button", { name: "Add codes" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/could not be confirmed/i);
    expect(screen.getByRole("alert").textContent).not.toContain("PRIVATE-CODE-777");
    expect(textarea).toHaveValue("PRIVATE-CODE-777");

    await user.click(screen.getByRole("button", { name: "Add codes" }));
    expect(await screen.findByText("1 code was added; 0 duplicates were already stocked.")).toBeTruthy();
    expect(textarea).toHaveValue("");
    const consoleText = consoleSpies.flatMap((spy) => spy.mock.calls.flat()).map(String).join(" ");
    expect(consoleText).not.toContain("PRIVATE-CODE-777");
  });

  it("rejects a code over 512 characters and more than 5,000 nonblank codes before sending", () => {
    render(<LicenseCodePanel productId={PRODUCT_ID} />);
    const textarea = screen.getByRole("textbox", { name: /license codes, one per line/i });
    const submit = screen.getByRole("button", { name: "Add codes" });

    fireEvent.change(textarea, { target: { value: `${"X".repeat(513)}\nOK` } });
    expect(screen.getByRole("alert")).toHaveTextContent(/512 characters or fewer/i);
    expect(submit).toBeDisabled();

    fireEvent.change(textarea, {
      target: { value: Array.from({ length: 5001 }, (_, index) => `CODE-${index}`).join("\n") },
    });
    expect(screen.getByRole("alert")).toHaveTextContent(/no more than 5,000/i);
    expect(submit).toBeDisabled();
    expect(addLicenseCodes).not.toHaveBeenCalled();
  });

  it("does not expose the code input until a product has been saved", () => {
    render(<LicenseCodePanel productId={null} />);
    expect(screen.getByText(/save this product first/i)).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("requires no downloadable file only for license-code products", () => {
    const complete = {
      title: "Training license",
      slug: "training-license",
      description: "Access for one training resource through a private code pool.",
      price_cents: 1500,
      product_kind: "digital_download",
      billing_model: "one_time",
      product_images: [{ url: "https://cdn.example.com/license.webp", alt: "License card" }],
      product_digital_assets: [],
    };

    expect(
      evaluatePublishReadiness({ ...complete, metadata: { digital_type: "license_code" } }),
    ).toMatchObject({ ok: true, reasons: [] });
    expect(evaluatePublishReadiness({ ...complete, metadata: { digital_type: "pdf" } }).reasons).toContain(
      "missing_asset",
    );
  });

  it("keeps saved delivery subtypes read-only and only saves license subtype on first creation", () => {
    expect(PRODUCT_DIALOG_SOURCE).toContain("Fixed after the first save to protect existing purchases.");
    expect(PRODUCT_DIALOG_SOURCE).toContain('<LicenseCodePanel key={editing.id ?? "new-license-product"}');
    expect(PRODUCT_DIALOG_SOURCE).toContain("mergeLicenseCodeProductMetadata(editing.metadata");
    expect(PRODUCT_DIALOG_SOURCE).toContain("isNewProduct: !editing.id");
    expect(PRODUCT_DIALOG_SOURCE).toContain("digitalType: v.digital_type");
  });

  it("preserves unrelated metadata when selecting license-code delivery at creation", () => {
    const existingMetadata = {
      fulfillment_note: "Keep this admin-only note",
      supplier: { batch: "spring-2026" },
      digital_type: "pdf",
    };

    expect(
      mergeLicenseCodeProductMetadata(existingMetadata, {
        isNewProduct: true,
        productKind: "digital_download",
        digitalType: "license_code",
      }),
    ).toEqual({ ...existingMetadata, digital_type: "license_code" });
    expect(
      mergeLicenseCodeProductMetadata(existingMetadata, {
        isNewProduct: false,
        productKind: "digital_download",
        digitalType: "license_code",
      }),
    ).toEqual(existingMetadata);
  });

  it("does not persist or log raw codes in the browser panel", () => {
    expect(CODE_PANEL_SOURCE).not.toMatch(/localStorage|sessionStorage|console\.(log|warn|error)/);
    expect(CODE_PANEL_SOURCE).not.toMatch(/JSON\.stringify\(codes\)/);
  });
});
