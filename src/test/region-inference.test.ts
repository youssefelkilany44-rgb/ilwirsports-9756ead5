import { describe, expect, it } from "vitest";
import { inferRegionSync } from "@/lib/region";

describe("region inference", () => {
  it("prefers the device timezone over a generic browser locale", () => {
    expect(inferRegionSync("en-US", "Asia/Kuala_Lumpur")).toBe("MY");
  });

  it("falls back to the browser locale when timezone is unknown", () => {
    expect(inferRegionSync("en-US", "Etc/Unknown")).toBe("US");
  });

  it("supports regional timezones without a language-country suffix", () => {
    expect(inferRegionSync("en", "Asia/Kuching")).toBe("MY");
  });
});
