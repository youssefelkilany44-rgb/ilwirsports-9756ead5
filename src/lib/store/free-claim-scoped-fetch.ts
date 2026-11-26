import { authBoot } from "@/lib/auth-boot";
import { createActorScopedFetch } from "@/lib/actor-scoped-fetch";

/** Preserve the captured claim holder after asynchronous auth middleware.
 * This checks request emission only; the canonical server still owns identity,
 * eligibility, idempotency, orders and rewards.
 */
export function createFreeClaimScopedFetch(
  actorId: string | null,
  assertCurrent: () => void,
): typeof globalThis.fetch {
  const assertHolder = () => {
    assertCurrent();
    const state = authBoot.getState();
    if (
      !state.authConfirmed ||
      (state.user?.id ?? null) !== actorId ||
      (actorId === null ? state.session !== null : state.session?.user.id !== actorId)
    ) {
      throw new Error("free_claim_scope_changed");
    }
  };

  if (actorId !== null) {
    return createActorScopedFetch({
      assertCurrent: assertHolder,
      accessToken: () => authBoot.getState().session?.access_token,
    });
  }

  // A confirmed guest uses the anonymous rail. Never let later middleware
  // attach another account's Authorization header to the frozen guest payload.
  return async (request, init) => {
    assertHolder();
    const headers = new Headers(
      init?.headers ?? (request instanceof Request ? request.headers : undefined),
    );
    if (headers.has("authorization")) throw new Error("free_claim_scope_changed");
    const outbound = new Request(request, { ...init, headers, credentials: "omit", redirect: "error" });
    assertHolder();
    const response = await globalThis.fetch(outbound);
    try {
      assertHolder();
    } catch (error) {
      void response.body?.cancel().catch(() => undefined);
      throw error;
    }
    return response;
  };
}
