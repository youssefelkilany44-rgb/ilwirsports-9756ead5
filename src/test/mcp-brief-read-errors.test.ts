import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ToolContext } from "@lovable.dev/mcp-js";
import canvaBriefTool from "@/lib/mcp/tools/ilwir-generate-canva-brief";
import videoPromptTool from "@/lib/mcp/tools/ilwir-generate-video-prompt";

const adminMocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  guardError: vi.fn((guard: { code: string; error: string }) => ({
    content: [{ type: "text" as const, text: `[${guard.code}] ${guard.error}` }],
    structuredContent: { error: { code: guard.code, message: guard.error } },
    isError: true,
  })),
  supabaseServiceRole: vi.fn(),
  jsonResult: vi.fn((payload: unknown, structuredKey?: string) => ({
    content: [{ type: "text" as const, text: JSON.stringify(payload) }],
    structuredContent: structuredKey ? { [structuredKey]: payload } : payload,
  })),
  errorResult: vi.fn((message: string, code: string) => ({
    content: [{ type: "text" as const, text: `[${code}] ${message}` }],
    structuredContent: { error: { code, message } },
    isError: true,
  })),
}));

vi.mock("@/lib/mcp/tools/_admin", () => adminMocks);

const PRODUCT_ID = "00000000-0000-0000-0000-000000000001";
const adminContext = {
  isAuthenticated: () => true,
  getToken: () => "admin-token",
  getUserId: () => "admin-user",
} as unknown as ToolContext;

function configureProductRead(result: { data: unknown; error: unknown }) {
  const maybeSingle = vi.fn().mockResolvedValue(result);
  const query = {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle,
  };
  adminMocks.supabaseServiceRole.mockReturnValue({
    from: vi.fn().mockReturnValue(query),
  });
  return maybeSingle;
}

describe("generated brief product read boundaries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    adminMocks.requireAdmin.mockResolvedValue({ ok: true, userId: "admin-user" });
  });

  it("returns read_failed instead of a Canva brief when the product read errors", async () => {
    configureProductRead({ data: null, error: { message: "products read unavailable" } });

    const result: any = await (canvaBriefTool as any).handler(
      { product_id: PRODUCT_ID, format: "ig_post_1x1" },
      adminContext,
    );

    expect(result.isError).toBe(true);
    expect(result.structuredContent.error).toEqual({
      code: "read_failed",
      message: "products read unavailable",
    });
  });

  it("returns read_failed instead of a video prompt when the product read errors", async () => {
    configureProductRead({ data: null, error: { message: "products read unavailable" } });

    const result: any = await (videoPromptTool as any).handler(
      { product_id: PRODUCT_ID, engine: "generic" },
      adminContext,
    );

    expect(result.isError).toBe(true);
    expect(result.structuredContent.error).toEqual({
      code: "read_failed",
      message: "products read unavailable",
    });
  });

  it("preserves the Canva success output for a healthy product read", async () => {
    configureProductRead({ data: { title: "Jersey" }, error: null });

    const result: any = await (canvaBriefTool as any).handler(
      { product_id: PRODUCT_ID, format: "poster_a3" },
      adminContext,
    );

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent.canva_brief).toEqual(
      expect.objectContaining({
        is_draft: true,
        subject: "Jersey",
        format: "poster_a3",
        export_size_px: { w: 3508, h: 4961 },
      }),
    );
  });

  it("preserves the video prompt success output for a healthy product read", async () => {
    configureProductRead({ data: { title: "Jersey" }, error: null });

    const result: any = await (videoPromptTool as any).handler(
      { product_id: PRODUCT_ID, engine: "generic" },
      adminContext,
    );

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent.video_prompt).toEqual(
      expect.objectContaining({
        is_draft: true,
        engine: "generic",
        subject: "Jersey",
      }),
    );
  });

  it("keeps the existing Canva fallback subject for a successful absence", async () => {
    configureProductRead({ data: null, error: null });

    const result: any = await (canvaBriefTool as any).handler(
      { product_id: PRODUCT_ID, feature_key: "Launch", format: "ig_post_1x1" },
      adminContext,
    );

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent.canva_brief.subject).toBe("Launch");
  });

  it("keeps the existing video fallback subject for a successful absence", async () => {
    configureProductRead({ data: null, error: null });

    const result: any = await (videoPromptTool as any).handler(
      { product_id: PRODUCT_ID, feature_key: "Launch", engine: "generic" },
      adminContext,
    );

    expect(result.isError).toBeFalsy();
    expect(result.structuredContent.video_prompt.subject).toBe("Launch");
  });
});
