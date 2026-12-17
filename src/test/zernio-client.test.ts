/**
 * Guards the three things that matter for a server-side credential client:
 * a missing key fails loudly and immediately, a whitespace-only key is treated
 * as missing rather than sent as an empty bearer token, and the SDK's shapes are
 * mapped to ours (including the enum-as-object form) without a network call.
 */
import { afterEach, describe, expect, it } from "vitest";
import {
  MissingZernioKeyError,
  createPost,
  listAccounts,
  plain,
  resetZernioClient,
  setZernioClientForTests,
  zernio,
} from "@/lib/zernio.server";

const originalKey = process.env.ZERNIO_API_KEY;

afterEach(() => {
  if (originalKey === undefined) delete process.env.ZERNIO_API_KEY;
  else process.env.ZERNIO_API_KEY = originalKey;
  resetZernioClient();
});

describe("Zernio client key handling", () => {
  it("refuses cleanly when ZERNIO_API_KEY is absent", async () => {
    delete process.env.ZERNIO_API_KEY;
    resetZernioClient();
    expect(() => zernio()).toThrow(MissingZernioKeyError);
    await expect(listAccounts()).rejects.toBeInstanceOf(MissingZernioKeyError);
  });

  it("treats a whitespace-only key as missing rather than sending an empty bearer token", () => {
    process.env.ZERNIO_API_KEY = "   ";
    resetZernioClient();
    expect(() => zernio()).toThrow(MissingZernioKeyError);
  });

  it("never puts the key in the error message", () => {
    delete process.env.ZERNIO_API_KEY;
    resetZernioClient();
    try {
      zernio();
      throw new Error("should have thrown");
    } catch (error) {
      expect((error as Error).message).not.toContain("Bearer");
    }
  });
});

describe("Zernio shape mapping", () => {
  it("maps an enum object or a bare string to the same platform string", () => {
    expect(plain("youtube")).toBe("youtube");
    expect(plain({ value: "youtube" })).toBe("youtube");
    expect(plain(undefined)).toBe("");
  });

  it("maps accounts from both payload shapes, _id first, and keeps a null username null", async () => {
    setZernioClientForTests({
      accounts: {
        listAccounts: async () => ({
          data: {
            accounts: [
              { _id: "acc_1", platform: { value: "youtube" }, username: "ilwir", displayName: "ILWIR", isActive: true },
              { id: "acc_2", platform: "instagram", username: null },
            ],
          },
        }),
      },
    } as never);

    const accounts = await listAccounts();
    expect(accounts).toEqual([
      { id: "acc_1", platform: "youtube", username: "ilwir", displayName: "ILWIR", isActive: true },
      { id: "acc_2", platform: "instagram", username: null, displayName: null, isActive: null },
    ]);
  });

  it("creates a draft without a scheduledFor unless one is passed", async () => {
    const calls: unknown[] = [];
    setZernioClientForTests({
      posts: {
        createPost: async (args: unknown) => {
          calls.push(args);
          return { data: { post: { _id: "post_1", status: { value: "draft" } } } };
        },
      },
    } as never);

    const draft = await createPost({ content: "hello", accountId: "acc_1", platform: "youtube" });
    expect(draft).toEqual({ id: "post_1", status: "draft" });
    expect(calls[0]).toEqual({
      body: { content: "hello", platforms: [{ platform: "youtube", accountId: "acc_1" }] },
    });

    await createPost({
      content: "hello",
      accountId: "acc_1",
      platform: "youtube",
      scheduledFor: "2026-12-18T09:00:00+08:00",
    });
    expect(calls[1]).toEqual({
      body: {
        content: "hello",
        platforms: [{ platform: "youtube", accountId: "acc_1" }],
        scheduledFor: "2026-12-18T09:00:00+08:00",
      },
    });
  });
});
