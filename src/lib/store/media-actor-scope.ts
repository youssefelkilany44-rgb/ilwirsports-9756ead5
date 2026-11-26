import { authBoot, type AuthBootState } from "@/lib/auth-boot";
import { createActorScopedFetch } from "@/lib/actor-scoped-fetch";

type ActorState = Pick<AuthBootState, "authConfirmed" | "actorRevision" | "user" | "session">;

/** A stale operation is discarded, not rendered as a failure for the next account. */
export class MediaActorScopeEnded extends Error {
  constructor() {
    super("Media operation no longer belongs to this view.");
    this.name = "MediaActorScopeEnded";
  }
}

export function createMediaActorScope(
  actor: string,
  actorRevision: number,
  readState: () => ActorState = authBoot.getState,
) {
  let mounted = false;
  let lifetime = 0;
  const isCurrent = (ticket = lifetime) => {
    const state = readState();
    return (
      mounted &&
      ticket === lifetime &&
      state.authConfirmed &&
      state.actorRevision === actorRevision &&
      state.user?.id === actor &&
      state.session?.user.id === actor
    );
  };
  const assertCurrent = (ticket = lifetime) => {
    if (!isCurrent(ticket)) throw new MediaActorScopeEnded();
  };
  const capture = () => {
    assertCurrent();
    return lifetime;
  };
  async function call<Result>(fn: () => Promise<Result>): Promise<Result> {
    const ticket = capture();
    try {
      const result = await fn();
      assertCurrent(ticket);
      return result;
    } catch (error) {
      assertCurrent(ticket);
      throw error;
    }
  }
  function wrap<Options, Result>(fn: (options: Options) => Promise<Result>) {
    return (options: Options) => {
      const ticket = capture();
      return call(() =>
        fn({
          ...options,
          // Global auth middleware awaits session restoration before the actual request.
          fetch: createActorScopedFetch({
            assertCurrent: () => assertCurrent(ticket),
            accessToken: () => readState().session?.access_token,
          }),
        }),
      );
    };
  }
  return {
    activate() {
      lifetime += 1;
      mounted = true;
    },
    dispose() {
      mounted = false;
      lifetime += 1;
    },
    isCurrent,
    assertCurrent,
    capture,
    call,
    wrap,
    accessToken(ticket: number) {
      assertCurrent(ticket);
      // A same-actor token refresh is allowed; never retain the token from before an await.
      const token = readState().session?.access_token;
      if (!token) throw new Error("Sign in again to resume the upload.");
      return token;
    },
  };
}
