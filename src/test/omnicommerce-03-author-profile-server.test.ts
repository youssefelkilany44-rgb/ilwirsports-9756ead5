import { beforeEach, describe, expect, it, vi } from "vitest";
import { canonicalJson } from "@/lib/store/mutation-protocol.server";
import { fingerprintConfirmState } from "@/lib/mcp/tools/_confirm-token";
import {
  saveAuthorProfileDraft,
  previewAuthorProfileMutation,
  confirmAuthorProfileMutation,
  getAuthorProfileOperation,
  readPublicAuthorProfile,
} from "@/lib/article-author-profile.server";
import { noAuthorPortrait, type AuthorProfileMutation } from "@/lib/article-author-profile";

type Reply = { data: unknown; error: { message?: string; code?: string } | null };
const mocks = vi.hoisted(() => ({
  replies: [] as Reply[],
  reads: [] as { table: string; filters: [string, unknown][] }[],
  rpc: vi.fn(),
  admin: vi.fn(),
  media: vi.fn(),
  issue: vi.fn(),
  verify: vi.fn(),
}));
vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    rpc: mocks.rpc,
    from: (table: string) => {
      const call = { table, filters: [] as [string, unknown][] };
      mocks.reads.push(call);
      const next = () => {
        const result = mocks.replies.shift();
        if (!result) throw new Error("Unexpected database read: " + table);
        return result;
      };
      const query: Record<string, unknown> = {};
      for (const method of ["select", "order", "limit", "like", "gt"]) query[method] = () => query;
      query.eq = (key: string, value: unknown) => {
        call.filters.push([key, value]);
        return query;
      };
      query.maybeSingle = async () => next();
      query.then = (resolve: (result: Reply) => unknown, reject?: (error: unknown) => unknown) =>
        Promise.resolve(next()).then(resolve, reject);
      return query;
    },
  },
}));
vi.mock("@/lib/require-admin.server", () => ({ assertAdmin: mocks.admin }));
vi.mock("@/lib/store/media-library.server", () => ({ readVerifiedMediaAsset: mocks.media }));
vi.mock("@/lib/mcp/tools/_confirm-token", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/mcp/tools/_confirm-token")>();
  return { ...original, issueConfirmToken: mocks.issue, verifyConfirmToken: mocks.verify };
});
const actor = "90000000-0000-4000-8000-000000000001";
const id = "10000000-0000-4000-8000-000000000001";
const requestId = "20000000-0000-4000-8000-000000000001";
const at = "2026-11-25T00:00:00.000Z";
const document = {
  name: "QA Contributor",
  aliases: ["QA Contributor"],
  bio: "Supplied biography.",
  role: "",
  expertise: [],
  sports: [],
  education: [],
  languages: [],
  projects: [],
  portraitAssetId: null,
};
const row = {
  id,
  slug: "writer-one",
  kind: "person",
  seeded_key: null,
  draft_name: document.name,
  version: 2,
  draft_revision: 2,
  published_revision: null,
  published_at: null,
  archived_at: null,
};
const revision = { revision: 2, document, portrait: noAuthorPortrait, created_at: at };
const saveRequest: AuthorProfileMutation = {
  action: "save",
  id,
  requestId,
  expectedVersion: 2,
  document,
};
const publishRequest: AuthorProfileMutation = {
  action: "publish",
  id,
  requestId,
  expectedVersion: 2,
  targetRevision: 2,
  approved: true,
  approvalNote: "Reviewed the supplied profile.",
};
function result(request: AuthorProfileMutation) {
  return {
    id,
    requestId,
    action: request.action,
    version: 3,
    draftRevision: request.action === "save" ? 3 : 2,
    publishedRevision: request.action === "publish" ? 2 : null,
    appliedRevision: request.action === "archive" ? null : request.action === "save" ? 3 : 2,
    archived: request.action === "archive",
    committedAt: at,
  };
}
const reply = (data: unknown) => mocks.replies.push({ data, error: null });
function savedReceipt(request: AuthorProfileMutation) {
  return {
    request_hash: fingerprintConfirmState(canonicalJson(request)),
    request_payload: request,
    result: result(request),
  };
}
function liveReads() {
  reply(null);
  reply(row);
  reply(revision);
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.replies.length = 0;
  mocks.reads.length = 0;
  mocks.admin.mockResolvedValue(undefined);
  mocks.issue.mockReturnValue("test-preview-proof");
  mocks.verify.mockReturnValue({ ok: true, nonce: "n".repeat(22) });
  mocks.rpc.mockResolvedValue({ data: result(saveRequest), error: null });
});

describe("author profile service authority and recovery", () => {
  it("denies a non-administrator before querying profile data", async () => {
    mocks.admin.mockRejectedValue(new Error("Admin access required"));
    await expect(saveAuthorProfileDraft(actor, saveRequest)).rejects.toThrow(
      "Admin access required",
    );
    expect(mocks.reads).toHaveLength(0);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("saves only an unpublished draft through the atomic RPC", async () => {
    reply(null);
    reply(row);
    await saveAuthorProfileDraft(actor, saveRequest);
    expect(mocks.rpc).toHaveBeenCalledWith(
      "mutate_article_author_profile",
      expect.objectContaining({
        p_actor: actor,
        p_request: saveRequest,
        p_portrait: noAuthorPortrait,
        p_confirm_nonce: null,
      }),
    );
    expect(mocks.issue).not.toHaveBeenCalled();
  });
  it("refuses a stale version before media verification or mutation", async () => {
    reply(null);
    reply({ ...row, version: 3 });
    await expect(saveAuthorProfileDraft(actor, saveRequest)).rejects.toThrow("stale_version");
    expect(mocks.media).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("returns the original receipt without current state or media reads after an uncertain save", async () => {
    reply(savedReceipt(saveRequest));
    expect(await saveAuthorProfileDraft(actor, saveRequest)).toEqual(result(saveRequest));
    expect(mocks.reads.map((read) => read.table)).toEqual(["article_author_profile_receipts"]);
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.media).not.toHaveBeenCalled();
  });
  it("binds actor/request recovery to the exact immutable payload", async () => {
    reply(savedReceipt(saveRequest));
    await expect(
      getAuthorProfileOperation(actor, {
        ...saveRequest,
        document: { ...document, bio: "Changed request" },
      }),
    ).rejects.toThrow("idempotency_conflict");
    expect(mocks.reads[0]?.filters).toContainEqual(["actor", actor]);
    expect(mocks.reads[0]?.filters).toContainEqual(["request_id", requestId]);
  });
  it("signs the actor, profile, exact request and saved revision", async () => {
    liveReads();
    const preview = await previewAuthorProfileMutation(actor, publishRequest);
    expect(preview.revision?.revision).toBe(2);
    expect(preview.request).toEqual(publishRequest);
    expect(mocks.issue).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: actor,
        target: id,
        tool: "store_author_profile_publish_archive",
        fingerprint: expect.stringMatching(/^[a-f0-9]{64}$/),
      }),
    );
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("refuses a stale signature before the atomic write", async () => {
    liveReads();
    mocks.verify.mockReturnValue({ ok: false, code: "confirm_token_stale" });
    await expect(
      confirmAuthorProfileMutation(actor, publishRequest, "wrong-proof"),
    ).rejects.toThrow("confirm_token_stale");
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("passes the verified nonce into the same transaction as the publication receipt", async () => {
    liveReads();
    mocks.rpc.mockResolvedValue({ data: result(publishRequest), error: null });
    expect(await confirmAuthorProfileMutation(actor, publishRequest, "test-preview-proof")).toEqual(
      result(publishRequest),
    );
    expect(mocks.rpc).toHaveBeenCalledWith(
      "mutate_article_author_profile",
      expect.objectContaining({
        p_request: publishRequest,
        p_confirm_nonce: "n".repeat(22),
        p_portrait: noAuthorPortrait,
      }),
    );
  });
  it("recovers a committed publication after token expiry without granting a new mutation", async () => {
    reply(savedReceipt(publishRequest));
    expect(await confirmAuthorProfileMutation(actor, publishRequest, "expired-proof")).toEqual(
      result(publishRequest),
    );
    expect(mocks.verify).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it("does not allow archiving the protected founder profile", async () => {
    reply(null);
    reply({ ...row, slug: "yusuf-hatem", seeded_key: "founder", draft_name: "Yusuf Hatem" });
    await expect(
      previewAuthorProfileMutation(actor, {
        action: "archive",
        id,
        requestId,
        expectedVersion: 2,
        reason: "Test",
      }),
    ).rejects.toThrow("protected_identity");
    expect(mocks.issue).not.toHaveBeenCalled();
  });
  it("fails closed when the candidate storage is missing", async () => {
    mocks.replies.push({
      data: null,
      error: { code: "42P01", message: "private database detail" },
    });
    await expect(saveAuthorProfileDraft(actor, saveRequest)).rejects.toThrow(
      "author_profile_storage_unavailable",
    );
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});

describe("approved public profile projection", () => {
  const { portraitAssetId: _privateId, ...fields } = document;
  const projection = {
    ...fields,
    slug: "writer-one",
    kind: "person",
    revision: 2,
    portraitUrl: null,
  };
  it("reads only the dedicated approved-revision RPC and exact byline", async () => {
    mocks.rpc.mockResolvedValue({ data: projection, error: null });
    expect(await readPublicAuthorProfile({ byline: "QA Contributor" })).toEqual(projection);
    expect(mocks.rpc).toHaveBeenCalledWith("read_article_author_profile", {
      p_slug: null,
      p_byline: "QA Contributor",
    });
    expect(mocks.reads).toHaveLength(0);
  });
  it("rejects an RPC result that does not match the requested exact alias", async () => {
    mocks.rpc.mockResolvedValue({ data: projection, error: null });
    expect(await readPublicAuthorProfile({ byline: "Another contributor" })).toBeNull();
  });
  it("rejects private fields or an altered founder identity", async () => {
    mocks.rpc.mockResolvedValueOnce({
      data: { ...projection, approvalNote: "Private evidence" },
      error: null,
    });
    expect(await readPublicAuthorProfile({ slug: "writer-one" })).toBeNull();
    mocks.rpc.mockResolvedValueOnce({ data: { ...projection, slug: "yusuf-hatem" }, error: null });
    expect(await readPublicAuthorProfile({ slug: "yusuf-hatem" })).toBeNull();
  });
  it("returns null for unpublished or archived profiles", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: null });
    expect(await readPublicAuthorProfile({ slug: "writer-one" })).toBeNull();
  });
});
