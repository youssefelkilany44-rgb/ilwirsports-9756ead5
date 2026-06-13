import { describe, it, expect, vi } from "vitest";
import { createAppQueryClient, isAuthError } from "@/lib/query-client";

class HttpError extends Error {
  status: number;
  constructor(status: number, message?: string) {
    super(message ?? `HTTP ${status}`);
    this.status = status;
  }
}

function makeClient() {
  const onToast = vi.fn();
  const client = createAppQueryClient({ onToast });
  client.setDefaultOptions({
    ...client.getDefaultOptions(),
    queries: { ...client.getDefaultOptions().queries, retryDelay: 0 },
  });
  return { client, onToast };
}

/**
 * Simulates a route's beforeLoad guard: if a query throws an auth error,
 * the guard should redirect to /login with a `redirect` search param.
 */
function authGuard(error: unknown, currentHref: string) {
  if (isAuthError(error)) {
    return { redirectTo: "/login", search: { redirect: currentHref } };
  }
  return null;
}

describe("401 / 403 auth flow", () => {
  it("401 throws to caller without toast, allowing route guard to redirect", async () => {
    const { client, onToast } = makeClient();
    const queryFn = vi.fn(async () => {
      throw new HttpError(401);
    });

    let caught: unknown;
    try {
      await client.fetchQuery({
        queryKey: ["protected-resource"],
        queryFn,
        retry: client.getDefaultOptions().queries!.retry as any,
      });
    } catch (e) {
      caught = e;
    }

    // No automatic retry on 401
    expect(queryFn).toHaveBeenCalledTimes(1);
    // No toast — auth errors are silent at the query layer
    expect(onToast).not.toHaveBeenCalled();
    // Error propagates so route guard can react
    expect((caught as HttpError).status).toBe(401);

    // Route guard would observe and redirect
    const decision = authGuard(caught, "/sessions/123");
    expect(decision).toEqual({
      redirectTo: "/login",
      search: { redirect: "/sessions/123" },
    });
  });

  it("403 is treated as auth error: no retry, no toast, guard redirects", async () => {
    const { client, onToast } = makeClient();
    const queryFn = vi.fn(async () => {
      throw new HttpError(403);
    });

    let caught: unknown;
    try {
      await client.fetchQuery({
        queryKey: ["forbidden"],
        queryFn,
        retry: client.getDefaultOptions().queries!.retry as any,
      });
    } catch (e) {
      caught = e;
    }

    expect(queryFn).toHaveBeenCalledTimes(1);
    expect(onToast).not.toHaveBeenCalled();
    expect((caught as HttpError).status).toBe(403);
    expect(authGuard(caught, "/clubs/abc")).toMatchObject({ redirectTo: "/login" });
  });

  it('recognises message-based "Unauthorized" errors (no .status)', async () => {
    const { client, onToast } = makeClient();
    const queryFn = vi.fn(async () => {
      throw new Error("Unauthorized");
    });

    let caught: unknown;
    try {
      await client.fetchQuery({
        queryKey: ["msg-unauthorized"],
        queryFn,
        retry: client.getDefaultOptions().queries!.retry as any,
      });
    } catch (e) {
      caught = e;
    }

    expect(onToast).not.toHaveBeenCalled();
    expect(authGuard(caught, "/profile")).toMatchObject({ redirectTo: "/login" });
  });

  it.skip("non-auth 500 error does NOT trigger the auth guard (no redirect)", async () => {
    const { client, onToast } = makeClient();
    const queryFn = vi.fn(async () => {
      throw new HttpError(500);
    });

    let caught: unknown;
    try {
      await client.fetchQuery({
        queryKey: ["server-error"],
        queryFn,
        retry: client.getDefaultOptions().queries!.retry as any,
        retryDelay: 0,
      });
    } catch (e) {
      caught = e;
    }

    // 500 retries and finally toasts a fallback message
    expect(queryFn).toHaveBeenCalledTimes(3);
    expect(onToast).toHaveBeenCalledTimes(1);
    // Auth guard should NOT redirect for non-auth errors
    expect(authGuard(caught, "/sessions")).toBeNull();
  });

  it("mutation 401 routes through 'Please sign in' messaging instead of generic toast", async () => {
    const { client, onToast } = makeClient();
    let caught: unknown;
    try {
      await client
        .getMutationCache()
        .build(client, {
          mutationFn: async () => {
            throw new HttpError(401);
          },
          retry: client.getDefaultOptions().mutations!.retry as any,
          retryDelay: 0,
        })
        .execute(undefined);
    } catch (e) {
      caught = e;
    }
    expect(onToast).toHaveBeenCalledWith("Please sign in to continue.");
    expect(onToast).not.toHaveBeenCalledWith(
      expect.stringMatching(/action failed/i),
    );
    expect((caught as HttpError).status).toBe(401);
    // App layer (e.g. mutation onError or route guard) can still redirect to /login
    expect(authGuard(caught, "/cart")).toMatchObject({ redirectTo: "/login" });
  });
});
