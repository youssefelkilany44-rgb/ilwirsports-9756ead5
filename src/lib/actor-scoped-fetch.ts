/** Run after asynchronous server-function middleware, at the actual network boundary.
 * The caller owns the captured actor, auth epoch and component lifetime check.
 * Credentials are compared in memory only and are never logged or persisted.
 */
export function createActorScopedFetch(options: {
  assertCurrent: () => void;
  accessToken: () => string | null | undefined;
  transport?: typeof globalThis.fetch;
}): typeof globalThis.fetch {
  return async (request, init) => {
    options.assertCurrent();
    const token = options.accessToken();
    const headers = new Headers(
      init?.headers ?? (request instanceof Request ? request.headers : undefined),
    );
    if (!token || headers.get("authorization") !== "Bearer " + token) {
      throw new Error("actor_scope_changed");
    }
    const response = await (options.transport ?? globalThis.fetch)(request, init);
    try {
      options.assertCurrent();
    } catch (error) {
      void response.body?.cancel().catch(() => undefined);
      throw error;
    }
    return response;
  };
}
