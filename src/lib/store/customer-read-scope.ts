import { createActorScopedFetch } from "@/lib/actor-scoped-fetch";

export type CustomerActorSnapshot = {
  authConfirmed: boolean;
  actorRevision: number;
  user: { id: string } | null;
  session: { user: { id: string }; access_token: string } | null;
};

/** Shared private-read key; no order or entitlement data is cached under a
 * global or optimistic user identity. A -> B -> A is a different epoch. */
export function customerReadKey(namespace: string, actor: string | null, revision: number, ...parts: string[]) {
  return [namespace, actor, revision, ...parts] as const;
}

/** Recheck both sides of the actual transport and before accepting the reply.
 * Never persist credentials or make a stale actor's response current again. */
export async function readForCustomer<T>(options: {
  actor: string | null;
  revision: number;
  signal?: AbortSignal;
  current: () => CustomerActorSnapshot;
  read: (transport: { signal?: AbortSignal; fetch: typeof globalThis.fetch }) => Promise<T>;
}): Promise<T> {
  const assertCurrent = () => {
    const now = options.current();
    if (options.signal?.aborted || !options.actor || !now.authConfirmed ||
        now.actorRevision !== options.revision || now.user?.id !== options.actor ||
        now.session?.user.id !== options.actor || !now.session.access_token) {
      throw new Error("customer_read_scope_changed");
    }
  };
  assertCurrent();
  try {
    const data = await options.read({
      signal: options.signal,
      fetch: createActorScopedFetch({
        assertCurrent,
        accessToken: () => options.current().session?.access_token,
      }),
    });
    assertCurrent();
    return data;
  } catch (error) {
    // Never let a stale account's 401 trigger the global lapse handler for
    // the new account, including rejected transports and middleware.
    assertCurrent();
    throw error;
  }
}

/** A failed/malformed answer is never an empty order history. */
export function requireCustomerOrderList<T>(data: T): T {
  if (!Array.isArray(data)) throw new Error("order_history_unavailable");
  return data;
}
