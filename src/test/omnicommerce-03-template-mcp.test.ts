// @vitest-environment node
import { beforeEach, describe, it, expect, vi } from "vitest";
import {
  listVisualTemplatesTool,
  assignVisualTemplateTool,
} from "@/lib/mcp/tools/visual-templates";
import { defaultTemplateAssignments } from "@/lib/store/visual-template";
import { TEMPLATE_ASSIGNMENTS_SLUG } from "@/lib/store/visual-template-input";
const mocks = vi.hoisted(() => ({
  allowed: true,
  list: vi.fn(),
  get: vi.fn(),
  preview: vi.fn(),
  confirm: vi.fn(),
}));
vi.mock("@lovable.dev/mcp-js", () => ({ defineTool: (definition: unknown) => definition }));
vi.mock("@/lib/mcp/tools/_admin", () => ({
  requireAdmin: async () =>
    mocks.allowed
      ? { ok: true, userId: "actor" }
      : { ok: false, code: "forbidden", error: "Denied" },
  guardError: () => ({ isError: true, structuredContent: { error: { code: "forbidden" } } }),
  jsonResult: (payload: unknown, key: string) => ({ structuredContent: { [key]: payload } }),
  errorResult: (message: string, code: string) => ({
    isError: true,
    structuredContent: { error: { message, code } },
  }),
}));
vi.mock("@/lib/store/visual-template.server", () => ({
  listVisualTemplates: (...args: unknown[]) => mocks.list(...args),
}));
vi.mock("@/lib/store/visual-page.server", () => ({
  getVisualPage: (...args: unknown[]) => mocks.get(...args),
  previewPageMutation: (...args: unknown[]) => mocks.preview(...args),
  confirmPageMutation: (...args: unknown[]) => mocks.confirm(...args),
}));
type Result = { isError?: boolean; structuredContent: Record<string, unknown> };
const call = (tool: unknown, input: unknown) =>
  (tool as { handler: (input: unknown, context: object) => Promise<Result> }).handler(input, {});
const request = () => ({
  id: "03000000-0000-4000-8000-000000000001",
  expected: 0,
  requestId: "03000000-0000-4000-8000-000000000002",
  action: "create",
  slug: TEMPLATE_ASSIGNMENTS_SLUG,
  kind: "landing",
  document: defaultTemplateAssignments(),
});
beforeEach(() => {
  mocks.allowed = true;
  mocks.list.mockReset();
  mocks.get.mockReset();
  mocks.preview.mockReset();
  mocks.confirm.mockReset();
  mocks.list.mockResolvedValue({ items: [], nextOffset: null });
  mocks.get.mockResolvedValue({ page: { slug: TEMPLATE_ASSIGNMENTS_SLUG, kind: "landing" } });
  mocks.preview.mockResolvedValue({ token: "signed" });
  mocks.confirm.mockResolvedValue({ request_id: "receipt" });
});
describe("template MCP adapters", () => {
  it("denies unauthorized calls before source access", async () => {
    mocks.allowed = false;
    expect((await call(listVisualTemplatesTool, {})).isError).toBe(true);
    expect((await call(assignVisualTemplateTool, { request: request() })).isError).toBe(true);
    expect(mocks.list).not.toHaveBeenCalled();
    expect(mocks.preview).not.toHaveBeenCalled();
    expect(mocks.get).not.toHaveBeenCalled();
  });
  it("bounds list pagination and never returns a draft document", async () => {
    expect(await call(listVisualTemplatesTool, { offset: 0, search: "template" })).toEqual({
      structuredContent: { templates: { items: [], nextOffset: null } },
    });
    expect(mocks.list).toHaveBeenCalledWith("actor", { offset: 0, search: "template" });
    mocks.list.mockClear();
    expect((await call(listVisualTemplatesTool, { offset: 10001, search: "" })).isError).toBe(true);
    expect(mocks.list).not.toHaveBeenCalled();
  });
  it("delegates exact signed preview and confirmation to the existing draft authority", async () => {
    const input = request();
    expect(await call(assignVisualTemplateTool, { request: input })).toEqual({
      structuredContent: { draft_preview: { token: "signed" } },
    });
    expect(mocks.preview).toHaveBeenCalledWith("actor", input);
    expect(await call(assignVisualTemplateTool, { request: input, token: "signed" })).toEqual({
      structuredContent: { draft_receipt: { request_id: "receipt" } },
    });
    expect(mocks.confirm).toHaveBeenCalledWith("actor", input, "signed");
  });
  it("rejects publication actions and assignment saves against an unrelated page", async () => {
    const base = request();
    const save = {
      id: base.id,
      expected: 1,
      requestId: base.requestId,
      action: "save",
      document: base.document,
    };
    mocks.get.mockResolvedValue({ page: { slug: "ordinary-page", kind: "landing" } });
    expect((await call(assignVisualTemplateTool, { request: save })).isError).toBe(true);
    const publish = { id: base.id, expected: 1, requestId: base.requestId, action: "publish" };
    expect((await call(assignVisualTemplateTool, { request: publish })).isError).toBe(true);
    expect(mocks.confirm).not.toHaveBeenCalled();
    expect(mocks.preview).not.toHaveBeenCalled();
  });
  it("sanitizes service failures without leaking internal details", async () => {
    mocks.preview.mockRejectedValue(new Error("SECRET_DATABASE_DETAIL"));
    const result = await call(assignVisualTemplateTool, { request: request() });
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result)).not.toContain("SECRET_DATABASE_DETAIL");
    expect(result.structuredContent.error).toMatchObject({ code: "visual_template_refused" });
  });
});
