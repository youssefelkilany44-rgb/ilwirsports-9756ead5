/**
 * Zernio client (server only).
 *
 * The API key is read from the server environment (ZERNIO_API_KEY) and is never
 * written to the repo, the client bundle or a log line. This module is the only
 * place the Zernio SDK is constructed; if the key is absent it refuses to build
 * and says exactly what is missing, rather than failing later at request time.
 *
 * Nothing in the app calls this yet: no route, no server function, no job. It is
 * plumbing that has been proven and reviewed before anything posts.
 *
 * Base URL and auth header are the SDK's own defaults:
 *   https://zernio.com/api/v1 , Authorization: Bearer $ZERNIO_API_KEY
 */
import Zernio from "@zernio/node";

export class MissingZernioKeyError extends Error {
  constructor() {
    super(
      "Zernio is not configured: ZERNIO_API_KEY is not set on the server. " +
        "Add it as a server secret to enable Zernio. It must never be committed " +
        "or shipped to the client.",
    );
    this.name = "MissingZernioKeyError";
  }
}

let cached: Zernio | null = null;

/** Build (once) a Zernio client from the environment. Throws if the key is absent. */
export function zernio(): Zernio {
  if (cached) return cached;
  const apiKey = process.env.ZERNIO_API_KEY?.trim();
  if (!apiKey) throw new MissingZernioKeyError();
  cached = new Zernio({ apiKey });
  return cached;
}

/** Test seam: forget the cached client (used by the tests, and after a key change). */
export function resetZernioClient(): void {
  cached = null;
}

/** Test seam: inject a client so the mapping can be exercised without a network call. */
export function setZernioClientForTests(client: Zernio | null): void {
  cached = client;
}

export type AccountSummary = {
  id: string;
  platform: string;
  username: string | null;
  displayName: string | null;
  isActive: boolean | null;
};

export type CreatedPost = {
  id: string;
  status: string;
};

type RawAccount = {
  _id?: string;
  id?: string;
  platform?: unknown;
  username?: string;
  displayName?: string;
  isActive?: boolean;
};

/** The SDK returns enums as objects with a `value`; accept either shape. */
export function plain(value: unknown): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && "value" in value) {
    return String((value as { value: unknown }).value);
  }
  return String(value ?? "");
}

/** Operation 1: list the accounts this key can publish to. Read-only. */
export async function listAccounts(): Promise<AccountSummary[]> {
  const result = await zernio().accounts.listAccounts();
  const payload =
    (result as { data?: { accounts?: RawAccount[] } }).data ?? (result as { accounts?: RawAccount[] });
  const accounts: RawAccount[] = payload?.accounts ?? [];
  return accounts.map((a) => ({
    id: String(a._id ?? a.id ?? ""),
    platform: plain(a.platform),
    username: a.username ?? null,
    displayName: a.displayName ?? null,
    isActive: typeof a.isActive === "boolean" ? a.isActive : null,
  }));
}

export type CreatePostInput = {
  /** The caption or description. */
  content: string;
  /** Account id from listAccounts(). */
  accountId: string;
  /** Platform of that account, e.g. "youtube". */
  platform: string;
  /** ISO 8601 with offset. Omit to create a draft; nothing is published by this module. */
  scheduledFor?: string;
};

/**
 * Operation 2: create a post.
 *
 * Deliberately does not set publishNow. Without scheduledFor the post is left as
 * a draft, so a caller has to opt in to a time. No route in this app calls this
 * yet; it exists so the plumbing is proven and reviewed before anything posts.
 */
export async function createPost(input: CreatePostInput): Promise<CreatedPost> {
  const body: Record<string, unknown> = {
    content: input.content,
    platforms: [{ platform: input.platform, accountId: input.accountId }],
  };
  if (input.scheduledFor) body.scheduledFor = input.scheduledFor;

  const result = await zernio().posts.createPost({ body });
  const payload =
    (result as { data?: { post?: { _id?: string; id?: string; status?: unknown } } }).data ?? {};
  const post = payload.post ?? {};
  return {
    id: String(post._id ?? post.id ?? ""),
    status: plain(post.status),
  };
}
