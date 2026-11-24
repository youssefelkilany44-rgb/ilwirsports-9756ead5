// @vitest-environment node
import { beforeEach, describe, it, expect, vi } from "vitest";
import { defaultTemplateAssignments } from "@/lib/store/visual-template";
import { TEMPLATE_ASSIGNMENTS_SLUG } from "@/lib/store/visual-template-input";
import { previewPageMutation, confirmPageMutation } from "@/lib/store/visual-page.server";
const state = vi.hoisted(() => ({
  denied: false,
  replay: false,
  read: vi.fn(),
  rpc: vi.fn(),
  pins: vi.fn(),
  verified: true,
}));
vi.mock("@/lib/staff-guard.server", () => ({
  STORE_WRITE_ROLES: ["admin"],
  assertStaff: async () => {
    if (state.denied) throw new Error("forbidden");
  },
}));
vi.mock("@/lib/store/visual-template.server", () => ({
  validateTemplatePins: (...args: unknown[]) => state.pins(...args),
}));
vi.mock("@/lib/mcp/tools/_confirm-token", () => ({
  issueConfirmToken: () => "signed",
  verifyConfirmToken: () =>
    state.verified ? { ok: true } : { ok: false, code: "confirm_token_invalid" },
  fingerprintConfirmState: (value: string) => value,
}));
vi.mock("@/lib/store/mutation-protocol.server", () => ({
  canonicalJson: (value: unknown) => JSON.stringify(value),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      const query = {
        select: () => query,
        eq: () => query,
        maybeSingle: async () => {
          state.read(table);
          return {
            data:
              table === "store_visual_page_receipts"
                ? state.replay
                  ? { request_id: "request" }
                  : null
                : null,
            error: null,
          };
        },
      };
      return query;
    },
    rpc: async (name: string, input: { p_request_id: string }) => {
      state.rpc(name, input);
      return {
        data: {
          request_id: input.p_request_id,
          page: { id: "03000000-0000-4000-8000-000000000001" },
        },
        error: null,
      };
    },
  },
}));
const request = () => ({
  id: "03000000-0000-4000-8000-000000000001",
  expected: 0,
  requestId: "03000000-0000-4000-8000-000000000002",
  action: "create" as const,
  slug: TEMPLATE_ASSIGNMENTS_SLUG,
  kind: "landing" as const,
  document: defaultTemplateAssignments(),
});
beforeEach(() => {
  state.denied = false;
  state.replay = false;
  state.verified = true;
  state.read.mockReset();
  state.rpc.mockReset();
  state.pins.mockReset();
  state.pins.mockResolvedValue(undefined);
});
describe("assignment authoring authority and recovery", () => {
  it("checks template pins before signing and again before a new confirmation", async () => {
    const input = request();
    expect((await previewPageMutation("actor", input)).token).toBe("signed");
    expect(state.pins).toHaveBeenCalledTimes(1);
    await confirmPageMutation("actor", input, "signed");
    expect(state.pins).toHaveBeenCalledTimes(2);
    expect(state.rpc).toHaveBeenCalledWith(
      "mutate_store_visual_page",
      expect.objectContaining({ p_request_id: input.requestId, p_document: input.document }),
    );
  });
  it("lets the atomic RPC reconcile an existing receipt after mutable source availability changes", async () => {
    state.replay = true;
    state.pins.mockRejectedValue(new Error("visual_template_unavailable"));
    const input = request();
    expect((await confirmPageMutation("actor", input, "signed")).request_id).toBe(input.requestId);
    expect(state.pins).not.toHaveBeenCalled();
    expect(state.rpc).toHaveBeenCalledTimes(1);
  });
  it("denies staff and invalid confirmation tokens before looking up a receipt or mutating", async () => {
    state.denied = true;
    await expect(previewPageMutation("guest", request())).rejects.toThrow("forbidden");
    await expect(confirmPageMutation("guest", request(), "signed")).rejects.toThrow("forbidden");
    state.denied = false;
    state.verified = false;
    await expect(confirmPageMutation("actor", request(), "invalid")).rejects.toThrow(
      "confirm_token_invalid",
    );
    expect(state.read).not.toHaveBeenCalled();
    expect(state.rpc).not.toHaveBeenCalled();
  });
  it("refuses a new confirmation if a pinned source changed between preview and confirm", async () => {
    const input = request();
    await previewPageMutation("actor", input);
    state.pins.mockRejectedValue(new Error("visual_template_entity_changed"));
    await expect(confirmPageMutation("actor", input, "signed")).rejects.toThrow(
      "visual_template_entity_changed",
    );
    expect(state.rpc).not.toHaveBeenCalled();
  });
});
