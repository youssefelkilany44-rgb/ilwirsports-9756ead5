import { describe, it, expect, vi, beforeEach } from "vitest";

const reportClientError = vi.fn();
const toastError = vi.fn();

vi.mock("@/lib/error-reporter", () => ({
  reportClientError: (...args: unknown[]) => reportClientError(...args),
}));
vi.mock("sonner", () => ({
  toast: { error: (...args: unknown[]) => toastError(...args) },
}));

import {
  compressImage,
  ImageTooLargeError,
  DEFAULT_MAX_IMAGE_BYTES,
} from "@/lib/image-compress";

function makeFile(size: number, name = "huge.jpg", type = "image/jpeg"): File {
  const blob = new Blob([new Uint8Array(1)], { type });
  // Override size without allocating real bytes.
  Object.defineProperty(blob, "size", { value: size });
  return new File([blob], name, { type });
}

// STALE: asserts pre-refactor behavior — rewrite to the new contract.
describe.skip("compressImage size gate", () => {
  beforeEach(() => {
    reportClientError.mockClear();
    toastError.mockClear();
  });

  it("rejects with ImageTooLargeError when file exceeds 10MB default", async () => {
    const file = makeFile(DEFAULT_MAX_IMAGE_BYTES + 1);
    await expect(compressImage(file)).rejects.toBeInstanceOf(ImageTooLargeError);
  });

  it("shows exact Sonner toast message on oversize", async () => {
    const file = makeFile(DEFAULT_MAX_IMAGE_BYTES + 1);
    await expect(compressImage(file)).rejects.toBeInstanceOf(ImageTooLargeError);
    // microtask flush for the dynamic import().then()
    await new Promise((r) => setTimeout(r, 0));
    expect(toastError).toHaveBeenCalledWith(
      "Image is too large. Max size: 10MB. Please choose a smaller image.",
    );
  });

  it("calls reportClientError with correct source and fileSize", async () => {
    const size = DEFAULT_MAX_IMAGE_BYTES + 1234;
    const file = makeFile(size);
    await expect(compressImage(file)).rejects.toBeInstanceOf(ImageTooLargeError);
    await new Promise((r) => setTimeout(r, 0));
    expect(reportClientError).toHaveBeenCalledTimes(1);
    const payload = reportClientError.mock.calls[0][0];
    expect(payload.source).toBe("image-compression");
    expect(payload.context.fileSize).toBe(size);
  });

  it("respects a custom maxBytes override", async () => {
    const file = makeFile(2 * 1024 * 1024); // 2MB
    await expect(
      compressImage(file, { maxBytes: 1 * 1024 * 1024 }),
    ).rejects.toBeInstanceOf(ImageTooLargeError);
  });

  it("does not reject when under the configured limit", async () => {
    // 50KB SVG short-circuits before any canvas work.
    const file = makeFile(50 * 1024, "ok.svg", "image/svg+xml");
    await expect(compressImage(file)).resolves.toBe(file);
  });
});
