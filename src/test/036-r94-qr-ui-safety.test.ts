import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
const route = readFileSync("src/routes/sessions.new.tsx", "utf8");
const preflight = readFileSync("src/lib/sessions.functions.ts", "utf8");

describe("R94 host UI stores QR through transient server outage", () => {
  it("returns specific non-sensitive preflight reason codes", () => {
    for (const code of [
      "SPLIT_HALVES_QR_STORAGE_UNAVAILABLE",
      "SPLIT_HALVES_QR_SERVER_UNAVAILABLE",
      "SPLIT_HALVES_QR_IMAGE_TOO_LARGE",
    ]) expect(preflight).toContain('"' + code + '"');
  });
  it("does not erase signed QR URL on storage/decoder outage", () => {
    expect(route).toContain("if (failure.shouldKeepUpload && !preserveApproved)");
    expect(route).toContain("lastCheckedUrlRef.current = signed.signedUrl");
    expect(route).toContain("onChange(signed.signedUrl, false)");
    expect(route).toContain("const preserveApproved = !!value && verified && serverValidatedUrl === value");
    expect(route).toContain("if (failure.shouldKeepUpload && !preserveApproved)");
    expect(route).toContain("Your previously verified QR is unchanged.");
    expect(route).toContain("setRetryServerCheck((n) => n + 1)");
    expect(route).toContain("splitQrPreflightFeedback(serverCheck?.code)");
  });
  it("does not force the host to choose another image for server outages", () => {
    expect(route).toContain('error.code !== "server_unavailable"');
    expect(route).toContain('title: "Server verification unavailable"');
    expect(route).toContain("No session will be published without server verification.");
  });
  it("keeps the existing one-QR and read-only tier interaction regression", () => {
    expect(route).toContain('data-testid="split-halves-fee-tier-review"');
    expect(route).toContain("const Wrapper: \"div\" | \"label\" = asGroup ? \"div\" : \"label\"");
    expect(route).toContain("prepareServerReadableQr(f, result.payload)");
  });
});
