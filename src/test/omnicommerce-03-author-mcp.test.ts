// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  listAuthorProfilesTool,
  getAuthorProfileTool,
  saveAuthorProfileDraftTool,
  previewAuthorProfileChangeTool,
  confirmAuthorProfileChangeTool,
  getAuthorProfileReceiptTool,
  readPublicAuthorProfileTool,
  authorProfileDomainModule,
} from "@/lib/mcp/tools/author-profiles";
import { emptyAuthorProfileDraft } from "@/lib/article-author-profile";

const h = vi.hoisted(() => ({
  allowed: true,
  list: vi.fn(),
  get: vi.fn(),
  save: vi.fn(),
  preview: vi.fn(),
  confirm: vi.fn(),
  receipt: vi.fn(),
  public: vi.fn(),
}));
vi.mock("@lovable.dev/mcp-js", () => ({ defineTool: (definition: unknown) => definition }));
vi.mock("@/lib/mcp/tools/_admin", () => ({
  requireAdmin: async () =>
    h.allowed
      ? { ok: true, userId: "current-admin" }
      : { ok: false, code: "forbidden", error: "Denied" },
  guardError: () => ({ isError: true, structuredContent: { error: { code: "forbidden" } } }),
  jsonResult: (payload: unknown, key: string) => ({ structuredContent: { [key]: payload } }),
  errorResult: (message: string, code: string) => ({
    isError: true,
    structuredContent: { error: { message, code } },
  }),
}));
vi.mock("@/lib/article-author-profile.server", () => ({
  listAuthorProfiles: (...args: unknown[]) => h.list(...args),
  getAuthorProfile: (...args: unknown[]) => h.get(...args),
  saveAuthorProfileDraft: (...args: unknown[]) => h.save(...args),
  previewAuthorProfileMutation: (...args: unknown[]) => h.preview(...args),
  confirmAuthorProfileMutation: (...args: unknown[]) => h.confirm(...args),
  getAuthorProfileOperation: (...args: unknown[]) => h.receipt(...args),
  readPublicAuthorProfile: (...args: unknown[]) => h.public(...args),
}));
type Result = { isError?: boolean; structuredContent: Record<string, unknown> };
const call = (tool: unknown, input: unknown) =>
  (tool as { handler: (input: unknown, context: object) => Promise<Result> }).handler(input, {});
const toolName = (tool: unknown) => (tool as { name: string }).name;
const profileId = "03000000-0000-4000-8000-000000000031";
const requestId = "03000000-0000-4000-8000-000000000032";
const draft = {
  ...emptyAuthorProfileDraft(),
  name: "Fixture Author",
  aliases: ["Fixture Author"],
};
const create = {
  id: profileId,
  requestId,
  action: "create",
  expectedVersion: 0,
  slug: "fixture-author",
  kind: "person",
  document: draft,
};
const save = {
  id: profileId,
  requestId,
  action: "save",
  expectedVersion: 2,
  document: draft,
};
const publish = {
  id: profileId,
  requestId,
  action: "publish",
  expectedVersion: 3,
  targetRevision: 2,
  approved: true,
  approvalNote: "Fixture owner-approved biography.",
};
const archive = {
  id: profileId,
  requestId,
  action: "archive",
  expectedVersion: 4,
  reason: "Fixture archive request.",
};
const publicProfile = {
  slug: "fixture-author",
  kind: "person",
  revision: 2,
  name: "Fixture Author",
  aliases: ["Fixture Author"],
  bio: "",
  role: "",
  expertise: [],
  sports: [],
  education: [],
  languages: [],
  projects: [],
  portraitUrl: null,
};
const cases = [
  ["list", listAuthorProfilesTool, {}],
  ["get", getAuthorProfileTool, { id: profileId }],
  ["save", saveAuthorProfileDraftTool, { request: save }],
  ["preview", previewAuthorProfileChangeTool, { request: publish }],
  ["confirm", confirmAuthorProfileChangeTool, { request: publish, token: "fixture-signed" }],
  ["receipt", getAuthorProfileReceiptTool, { request: save }],
  ["public", readPublicAuthorProfileTool, { lookup: { byline: "Fixture Author" } }],
] as const;
beforeEach(() => {
  h.allowed = true;
  for (const fn of [h.list, h.get, h.save, h.preview, h.confirm, h.receipt, h.public])
    fn.mockReset();
  h.list.mockResolvedValue({ items: [], nextCursor: null });
  h.get.mockResolvedValue({ profile: { id: profileId }, revision: { revision: 2 }, history: [] });
  h.save.mockResolvedValue({ requestId, version: 3 });
  h.preview.mockResolvedValue({ request: publish, token: "fixture-signed" });
  h.confirm.mockResolvedValue({ requestId, version: 4 });
  h.receipt.mockResolvedValue(null);
  h.public.mockResolvedValue(publicProfile);
});

describe("author profile MCP adapters", () => {
  it.each(cases)("denies %s before any service access", async (_label, tool, input) => {
    h.allowed = false;
    expect((await call(tool, input)).structuredContent.error).toEqual({ code: "forbidden" });
    for (const fn of [h.list, h.get, h.save, h.preview, h.confirm, h.receipt, h.public]) {
      expect(fn).not.toHaveBeenCalled();
    }
  });

  it("passes bounded identity inputs with the verified admin, without accepting a caller actor", async () => {
    expect(await call(listAuthorProfilesTool, { search: "fixture", cursor: "earlier" })).toEqual({
      structuredContent: { author_profiles: { items: [], nextCursor: null } },
    });
    expect(h.list).toHaveBeenCalledExactlyOnceWith("current-admin", {
      search: "fixture",
      cursor: "earlier",
    });
    expect((await call(listAuthorProfilesTool, { search: "", actor: "other" })).isError).toBe(true);
    expect((await call(listAuthorProfilesTool, { cursor: "../private" })).isError).toBe(true);
    await call(getAuthorProfileTool, { id: profileId, revision: 2 });
    expect(h.get).toHaveBeenCalledExactlyOnceWith("current-admin", { id: profileId, revision: 2 });
    expect((await call(getAuthorProfileTool, { id: profileId, revision: 0 })).isError).toBe(true);
  });

  it.each([create, save])(
    "delegates the exact $action private draft without publishing",
    async (request) => {
      expect(await call(saveAuthorProfileDraftTool, { request })).toEqual({
        structuredContent: { receipt: { requestId, version: 3 } },
      });
      expect(h.save).toHaveBeenCalledExactlyOnceWith("current-admin", request);
      expect(h.preview).not.toHaveBeenCalled();
      expect(h.confirm).not.toHaveBeenCalled();
    },
  );

  it("rejects live actions on draft save and private draft actions on signed live tools", async () => {
    for (const request of [publish, archive]) {
      expect((await call(saveAuthorProfileDraftTool, { request })).isError).toBe(true);
    }
    for (const request of [create, save]) {
      expect((await call(previewAuthorProfileChangeTool, { request })).isError).toBe(true);
      expect(
        (await call(confirmAuthorProfileChangeTool, { request, token: "fixture" })).isError,
      ).toBe(true);
    }
    expect(h.save).not.toHaveBeenCalled();
    expect(h.preview).not.toHaveBeenCalled();
    expect(h.confirm).not.toHaveBeenCalled();
  });

  it.each([publish, archive])(
    "preserves the exact $action preview request and confirmation token",
    async (request) => {
      await call(previewAuthorProfileChangeTool, { request });
      expect(h.preview).toHaveBeenCalledExactlyOnceWith("current-admin", request);
      await call(confirmAuthorProfileChangeTool, { request, token: "fixture-signed" });
      expect(h.confirm).toHaveBeenCalledExactlyOnceWith("current-admin", request, "fixture-signed");
      expect(h.save).not.toHaveBeenCalled();
    },
  );

  it("refuses missing approval, missing tokens and extra confirmation fields before mutation", async () => {
    expect(
      (
        await call(previewAuthorProfileChangeTool, {
          request: { ...publish, approved: false },
        })
      ).isError,
    ).toBe(true);
    for (const input of [
      { request: publish },
      { request: publish, token: "" },
      { request: publish, token: "fixture-signed", actor: "other" },
      { request: { ...publish, targetRevision: 0 }, token: "fixture-signed" },
    ])
      expect((await call(confirmAuthorProfileChangeTool, input)).isError).toBe(true);
    expect(h.preview).not.toHaveBeenCalled();
    expect(h.confirm).not.toHaveBeenCalled();
  });

  it("recovers with the complete unchanged request and preserves an unknown receipt as null", async () => {
    expect(await call(getAuthorProfileReceiptTool, { request: save })).toEqual({
      structuredContent: { receipt: null },
    });
    expect(h.receipt).toHaveBeenCalledExactlyOnceWith("current-admin", save);
    expect(
      (
        await call(getAuthorProfileReceiptTool, {
          request: { id: profileId, requestId },
        })
      ).isError,
    ).toBe(true);
    expect(h.save).not.toHaveBeenCalled();
    expect(h.confirm).not.toHaveBeenCalled();
  });

  it("keeps public projection exact and distinguishes absence from an unavailable read", async () => {
    expect(
      await call(readPublicAuthorProfileTool, { lookup: { byline: "Fixture Author" } }),
    ).toEqual({
      structuredContent: { author_profile: publicProfile },
    });
    expect(h.public).toHaveBeenCalledExactlyOnceWith({ byline: "Fixture Author" });
    h.public.mockResolvedValueOnce(null);
    expect(await call(readPublicAuthorProfileTool, { lookup: { slug: "fixture-author" } })).toEqual(
      {
        structuredContent: { author_profile: null },
      },
    );
    h.public.mockResolvedValueOnce({ ...publicProfile, approvalNote: "PRIVATE_FIXTURE" });
    const invalid = await call(readPublicAuthorProfileTool, { lookup: { slug: "fixture-author" } });
    expect(invalid.isError).toBe(true);
    expect(JSON.stringify(invalid)).not.toContain("PRIVATE_FIXTURE");
    h.public.mockRejectedValueOnce(new Error("PRIVATE_DATABASE_DETAIL"));
    const unavailable = await call(readPublicAuthorProfileTool, {
      lookup: { slug: "fixture-author" },
    });
    expect(unavailable.isError).toBe(true);
    expect(unavailable.structuredContent).not.toHaveProperty("author_profile");
  });

  it.each(cases)("sanitizes %s service failures", async (key, tool, input) => {
    h[key].mockRejectedValueOnce(new Error("SECRET_TOKEN_AND_DATABASE_DETAIL"));
    const result = await call(tool, input);
    expect(result.isError).toBe(true);
    expect(result.structuredContent.error).toMatchObject({ code: "author_profile_refused" });
    expect(JSON.stringify(result)).not.toContain("SECRET_TOKEN_AND_DATABASE_DETAIL");
  });

  it("exports seven exact admin policies with signed confirmation only for a live mutation", () => {
    const entries = authorProfileDomainModule.tools;
    expect(entries.map((entry) => toolName(entry.tool))).toEqual(
      cases.map((entry) => toolName(entry[1])),
    );
    expect(new Set(entries.map((entry) => toolName(entry.tool))).size).toBe(7);
    for (const entry of entries) {
      expect(entry.audience).toEqual(["admin", "super_admin"]);
      expect(entry.enforcement).toBe("handler");
      expect(entry.ownerLane).toBe("agent3");
    }
    const writes = entries.filter((entry) => entry.risk === "reversible_write");
    expect(
      writes.map((entry) => [toolName(entry.tool), entry.confirmation, entry.idempotency]),
    ).toEqual([
      ["store_save_author_profile_draft", "none", "operation_key"],
      ["store_confirm_author_profile_change", "signed_one_use", "operation_key"],
    ]);
  });
});
