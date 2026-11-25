// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  getMediaUploadCapabilitiesTool,
  mediaLibraryDomainModule,
} from "@/lib/mcp/tools/media-library";
import { GLB_STATIC_PROFILE } from "@/lib/store/media-glb";

const h = vi.hoisted(() => ({ allowed: true, capabilities: vi.fn() }));
vi.mock("@lovable.dev/mcp-js", () => ({ defineTool: (definition: unknown) => definition }));
vi.mock("@/lib/mcp/tools/_admin", () => ({
  requireAdmin: async () =>
    h.allowed
      ? { ok: true, userId: "verified-admin" }
      : { ok: false, code: "forbidden", error: "Denied" },
  guardError: () => ({ isError: true, structuredContent: { error: { code: "forbidden" } } }),
  jsonResult: (payload: unknown, key: string) => ({ structuredContent: { [key]: payload } }),
  errorResult: (message: string, code: string) => ({
    isError: true,
    structuredContent: { error: { message, code } },
  }),
}));
vi.mock("@/lib/store/media-library.server", () => ({
  getMediaUploadCapabilities: (...args: unknown[]) => h.capabilities(...args),
}));
type Result = { isError?: boolean; structuredContent: Record<string, unknown> };
const call = (input: unknown = {}) =>
  (
    getMediaUploadCapabilitiesTool as unknown as {
      handler: (input: unknown, context: object) => Promise<Result>;
    }
  ).handler(input, {});
beforeEach(() => {
  h.allowed = true;
  h.capabilities.mockReset();
  h.capabilities.mockResolvedValue({
    modelsAvailable: false,
    modelProfile: null,
    documentsAvailable: false,
  });
});

describe("media upload capability MCP adapter", () => {
  it("denies unauthorized access before reading capability state", async () => {
    h.allowed = false;
    expect((await call()).structuredContent.error).toEqual({ code: "forbidden" });
    expect(h.capabilities).not.toHaveBeenCalled();
  });

  it("rejects a caller-supplied actor or requested enablement", async () => {
    expect((await call({ actor: "other" })).isError).toBe(true);
    expect((await call({ modelsAvailable: true })).isError).toBe(true);
    expect(h.capabilities).not.toHaveBeenCalled();
  });

  it("reports missing prerequisites as disabled without inventing support", async () => {
    expect(await call()).toEqual({
      structuredContent: {
        capabilities: { modelsAvailable: false, modelProfile: null, documentsAvailable: false },
      },
    });
    expect(h.capabilities).toHaveBeenCalledExactlyOnceWith("verified-admin");
  });

  it("returns only the exact supported static model profile when the authority enables it", async () => {
    const capabilities = {
      modelsAvailable: true,
      modelProfile: GLB_STATIC_PROFILE,
      documentsAvailable: false,
    };
    h.capabilities.mockResolvedValue(capabilities);
    expect(await call()).toEqual({ structuredContent: { capabilities } });
    expect(h.capabilities).toHaveBeenCalledExactlyOnceWith("verified-admin");
  });

  it.each([
    { modelsAvailable: true, modelProfile: null, documentsAvailable: false },
    { modelsAvailable: false, modelProfile: GLB_STATIC_PROFILE, documentsAvailable: false },
    { modelsAvailable: true, modelProfile: "future-unknown-profile", documentsAvailable: false },
    { modelsAvailable: true, modelProfile: GLB_STATIC_PROFILE, documentsAvailable: true },
    {
      modelsAvailable: true,
      modelProfile: GLB_STATIC_PROFILE,
      documentsAvailable: false,
      privateConfig: "PRIVATE_FIXTURE",
    },
  ])("refuses malformed or unimplemented capability output %#", async (capabilities) => {
    h.capabilities.mockResolvedValue(capabilities);
    const result = await call();
    expect(result.isError).toBe(true);
    expect(result.structuredContent).not.toHaveProperty("capabilities");
    expect(JSON.stringify(result)).not.toContain("PRIVATE_FIXTURE");
  });

  it("sanitizes failures while preserving unavailable as an error", async () => {
    h.capabilities.mockRejectedValue(new Error("PRIVATE_SERVICE_CONFIGURATION"));
    const result = await call();
    expect(result.isError).toBe(true);
    expect(result.structuredContent.error).toMatchObject({ code: "media_operation_failed" });
    expect(JSON.stringify(result)).not.toContain("PRIVATE_SERVICE_CONFIGURATION");
  });

  it("exports one read-only admin policy without changing existing mutation policies", () => {
    const entries = mediaLibraryDomainModule.tools.filter(
      (entry) => entry.tool === getMediaUploadCapabilitiesTool,
    );
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      audience: ["admin", "super_admin"],
      enforcement: "handler",
      risk: "read",
      confirmation: "none",
      idempotency: "read_only",
      ownerLane: "agent3",
    });
    const tool = getMediaUploadCapabilitiesTool as unknown as {
      name: string;
      annotations: { readOnlyHint: boolean };
    };
    expect(tool.name).toBe("store_media_upload_capabilities");
    expect(tool.annotations.readOnlyHint).toBe(true);
  });
});
