/**
 * Spec 015 T021 / FR-C01 — admin digital asset upload + versioning.
 *
 * Layers:
 *  1. `src/lib/store/digital-asset-upload.ts` — pure policy (allow-list,
 *     200 MB cap, product-scoped path). Unit-tested directly.
 *  2. `DigitalAssetPanel` — save-first empty state, client rejection of `.exe`
 *     and oversize files, signed-URL → PUT → attach flow, version notice.
 *     Server functions are mocked at the module boundary.
 *  3. Source-shape pins: the dialog mounts the panel for `digital_download`
 *     only; the three server functions are staff-guarded and the attach path
 *     goes through T012 `attachDigitalAsset` (version bump, old row kept).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { fireEvent, render, screen, waitFor, cleanup } from "@testing-library/react";
import React from "react";
import {
  DIGITAL_ASSET_TOO_LARGE,
  DIGITAL_ASSET_TYPE_REJECTED,
  MAX_DIGITAL_ASSET_BYTES,
  buildDigitalAssetPath,
  digitalAssetAcceptAttr,
  digitalAssetExt,
  isDigitalAssetPathFor,
  validateDigitalAssetFile,
} from "@/lib/store/digital-asset-upload";
import {
  attachProductDigitalAsset,
  getDigitalAssetUploadUrl,
  listProductDigitalAssets,
} from "@/lib/admin.functions";
import { DigitalAssetPanel } from "@/routes/admin.store.products/-digital-asset-panel";

vi.mock("@/lib/admin.functions", () => ({
  getDigitalAssetUploadUrl: vi.fn(),
  attachProductDigitalAsset: vi.fn(),
  listProductDigitalAssets: vi.fn(),
}));

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const mockedUrl = vi.mocked(getDigitalAssetUploadUrl);
const mockedAttach = vi.mocked(attachProductDigitalAsset);
const mockedList = vi.mocked(listProductDigitalAssets);

beforeEach(() => {
  vi.clearAllMocks();
  mockedList.mockResolvedValue([]);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("T021 upload policy — allow-list", () => {
  it.each(["guide.pdf", "pack.ZIP", "book.epub", "demo.mp4", "sample.mp3", "cover.png", "cover.JPG"])(
    "accepts %s",
    (name) => {
      expect(validateDigitalAssetFile({ filename: name, bytes: 1024 })).toEqual({ ok: true });
    },
  );

  it.each(["setup.exe", "img.svg", "page.html", "run.js", "noext", ".hidden", "archive.tar.gz"])(
    "rejects %s with DIGITAL_ASSET_TYPE_REJECTED",
    (name) => {
      const res = validateDigitalAssetFile({ filename: name, bytes: 1024 });
      expect(res).toEqual({
        ok: false,
        code: DIGITAL_ASSET_TYPE_REJECTED,
        message: expect.stringContaining("Allowed:"),
      });
    },
  );

  it("derives extensions case-insensitively and from the basename", () => {
    expect(digitalAssetExt("C:\\fakepath\\GUIDE.PDF")).toBe("pdf");
    expect(digitalAssetExt("noext")).toBe("");
  });

  it("exposes an accept attribute from the allow-list (no .exe)", () => {
    const accept = digitalAssetAcceptAttr();
    expect(accept).toContain(".pdf");
    expect(accept).toContain(".mp4");
    expect(accept).not.toContain(".exe");
  });
});

describe("T021 upload policy — size cap and paths", () => {
  it("caps uploads at exactly 200 MB", () => {
    expect(MAX_DIGITAL_ASSET_BYTES).toBe(200 * 1024 * 1024);
    expect(validateDigitalAssetFile({ filename: "a.pdf", bytes: MAX_DIGITAL_ASSET_BYTES })).toEqual({
      ok: true,
    });
    expect(validateDigitalAssetFile({ filename: "a.pdf", bytes: MAX_DIGITAL_ASSET_BYTES + 1 })).toEqual({
      ok: false,
      code: DIGITAL_ASSET_TOO_LARGE,
      message: expect.stringContaining("200 MB"),
    });
    expect(validateDigitalAssetFile({ filename: "a.pdf", bytes: null })).toEqual({ ok: true });
  });

  it("mints product-scoped keys with a sanitised extension", () => {
    const path = buildDigitalAssetPath("11111111-1111-4111-8111-111111111111", "pdf");
    expect(path.startsWith("digital/11111111-1111-4111-8111-111111111111/")).toBe(true);
    expect(path.endsWith(".pdf")).toBe(true);
    expect(buildDigitalAssetPath("p", "PDF")).toMatch(/\.pdf$/);
  });

  it("only accepts keys minted for the same product", () => {
    const pid = "11111111-1111-4111-8111-111111111111";
    expect(isDigitalAssetPathFor(`digital/${pid}/x.pdf`, pid)).toBe(true);
    expect(isDigitalAssetPathFor(`digital/other/x.pdf`, pid)).toBe(false);
    expect(isDigitalAssetPathFor(`store-assets/x.pdf`, pid)).toBe(false);
  });
});

describe("T021 DigitalAssetPanel", () => {
  it("asks for a saved draft when there is no product id", () => {
    render(<DigitalAssetPanel productId={null} />);
    expect(screen.getByText(/save this product as a draft first/i)).toBeDefined();
    expect(screen.queryByLabelText(/replacement file/i)).toBeNull();
  });

  it("shows the empty state and picker for a product with no file", async () => {
    render(<DigitalAssetPanel productId="11111111-1111-4111-8111-111111111111" />);
    expect(await screen.findByText(/cannot be published without one/i)).toBeDefined();
    expect(screen.getByLabelText(/replacement file/i)).toBeDefined();
    const button = screen.getByRole("button", { name: /upload & attach/i });
    expect(button.className).toContain("min-h-[44px]");
  });

  it("shows the current version and keeps previous versions visible", async () => {
    mockedList.mockResolvedValue([
      {
        id: "a",
        filename: "v2.pdf",
        mime: "application/pdf",
        bytes: 1024,
        version: 2,
        is_current: true,
        created_at: "2026-10-03T00:00:00Z",
      },
      {
        id: "b",
        filename: "v1.pdf",
        mime: "application/pdf",
        bytes: 900,
        version: 1,
        is_current: false,
        created_at: "2026-10-02T00:00:00Z",
      },
    ]);
    render(<DigitalAssetPanel productId="11111111-1111-4111-8111-111111111111" />);
    expect(await screen.findByText(/v2\.pdf/)).toBeDefined();
    expect(screen.getByText(/1 previous version kept for audit/)).toBeDefined();
  });

  it("rejects an .exe before any server call", async () => {
    render(<DigitalAssetPanel productId="11111111-1111-4111-8111-111111111111" />);
    await screen.findByLabelText(/replacement file/i);
    const input = screen.getByLabelText(/replacement file/i) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["x"], "setup.exe")] } });
    expect(await screen.findByRole("alert")).toBeDefined();
    expect(mockedUrl).not.toHaveBeenCalled();
  });

  it("rejects an oversize file before any server call", async () => {
    render(<DigitalAssetPanel productId="11111111-1111-4111-8111-111111111111" />);
    await screen.findByLabelText(/replacement file/i);
    const big = new File(["x"], "big.pdf");
    Object.defineProperty(big, "size", { value: MAX_DIGITAL_ASSET_BYTES + 1 });
    const input = screen.getByLabelText(/replacement file/i) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [big] } });
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("200 MB");
    expect(mockedUrl).not.toHaveBeenCalled();
  });

  it("uploads a valid file: signed URL → PUT → attach → version notice", async () => {
    const pid = "11111111-1111-4111-8111-111111111111";
    mockedList.mockResolvedValue([]);
    mockedUrl.mockResolvedValue({ signedUrl: "https://signed.example/put", token: "t", path: `digital/${pid}/x.pdf` });
    mockedAttach.mockResolvedValue({ version: 1 } as never);
    const put = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", put);

    render(<DigitalAssetPanel productId={pid} />);
    await screen.findByLabelText(/replacement file/i);
    const input = screen.getByLabelText(/replacement file/i) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["pdf-bytes"], "guide.pdf")] } });
    fireEvent.click(screen.getByRole("button", { name: /upload & attach/i }));

    await waitFor(() => expect(mockedUrl).toHaveBeenCalled());
    expect(mockedUrl).toHaveBeenCalledWith({ data: { productId: pid, ext: "pdf", bytes: 9 } });
    await waitFor(() => expect(mockedAttach).toHaveBeenCalled());
    expect(put).toHaveBeenCalledWith(
      "https://signed.example/put",
      expect.objectContaining({ method: "PUT" }),
    );
    expect(await screen.findByText(/attached guide\.pdf as version 1/i)).toBeDefined();
  });
});

describe("T021 server + dialog shape", () => {
  const ADMIN = read("src/lib/admin.functions.ts");

  function bodyOf(source: string, name: string): string {
    const start = source.indexOf(`export const ${name} = createServerFn`);
    expect(start, `missing ${name}`).toBeGreaterThanOrEqual(0);
    const next = source.indexOf("export const ", start + 10);
    return source.slice(start, next === -1 ? undefined : next);
  }

  it("exposes three staff-guarded digital asset functions on the private bucket", () => {
    for (const name of ["getDigitalAssetUploadUrl", "attachProductDigitalAsset", "listProductDigitalAssets"]) {
      const body = bodyOf(ADMIN, name);
      expect(body).toContain('assertStaff(supabase, userId, ["admin", "store_manager"])');
    }
    expect(bodyOf(ADMIN, "getDigitalAssetUploadUrl")).toContain("createSignedUploadUrl");
    // The private bucket arrives via the shared DIGITAL_BUCKET constant
    // (`store-digital`), never a second hardcoded string.
    expect(bodyOf(ADMIN, "getDigitalAssetUploadUrl")).toContain("DIGITAL_BUCKET");
    expect(bodyOf(ADMIN, "getDigitalAssetUploadUrl")).toContain(".from(DIGITAL_BUCKET)");
    expect(bodyOf(ADMIN, "listProductDigitalAssets")).toContain("product_digital_assets");
  });

  it("routes attach through T012 attachDigitalAsset (version bump, old row kept)", () => {
    const body = bodyOf(ADMIN, "attachProductDigitalAsset");
    expect(body).toContain("attachDigitalAsset(");
    expect(body).toContain("isDigitalAssetPathFor");
    expect(body).not.toContain('.from("product_digital_assets")');
  });

  it("mounts the panel for digital_download only", () => {
    const dialog = read("src/routes/admin.store.products/-product-dialog.tsx");
    expect(dialog).toContain('import { DigitalAssetPanel } from "./-digital-asset-panel"');
    expect(dialog).toContain('v.product_kind === "digital_download"');
    expect(dialog).toContain("<DigitalAssetPanel productId={v.id ?? null} />");
  });
});
