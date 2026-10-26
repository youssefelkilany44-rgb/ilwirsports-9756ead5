import { getClientUserId } from "@/lib/require-auth-client";
import { authBoot } from "@/lib/auth-boot";

/**
 * Thrown when the signed-in identity changed across a read (PD D5-F3).
 *
 * Refusing is correct: it stops account A's roster landing in account B's
 * cache. But it is a *discarded read*, not a server fault, and callers that
 * only ever showed it as an error were reporting a transient race to the
 * player. Distinct class so a caller can tell it apart from a real failure
 * without string-matching a message.
 */
export class ActorChangedError extends Error {
  constructor() {
    super("Account changed while loading sessions");
    this.name = "ActorChangedError";
  }
}

/** True only for the D5-F3 race. A look-alike plain Error is NOT the race. */
export function isActorChangedError(err: unknown): err is ActorChangedError {
  return err instanceof ActorChangedError;
}

/** Query functions must resolve to data or null, never undefined. */
export function actorChangedQueryResult<T>(cached: T | undefined): T | null {
  return cached ?? null;
}

/** Do not store a response in an actor's query cache after identity changed. */
export async function readForSessionActor<T>(actorId: string | null, read: () => Promise<T>): Promise<T> {
  let identityChanged = false;
  const unsubscribe = authBoot.subscribe(() => {
    if (getClientUserId() !== actorId) identityChanged = true;
  });
  const assertCurrent = () => {
    if (identityChanged || getClientUserId() !== actorId) throw new ActorChangedError();
  };
  try {
    assertCurrent();
    const data = await read();
    assertCurrent();
    return data;
  } finally {
    unsubscribe();
  }
}
