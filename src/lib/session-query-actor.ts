import { getClientUserId } from "@/lib/require-auth-client";
import { authBoot } from "@/lib/auth-boot";

/** Do not store a response in an actor's query cache after identity changed. */
export async function readForSessionActor<T>(actorId: string | null, read: () => Promise<T>): Promise<T> {
  let identityChanged = false;
  const unsubscribe = authBoot.subscribe(() => {
    if (getClientUserId() !== actorId) identityChanged = true;
  });
  const assertCurrent = () => {
    if (identityChanged || getClientUserId() !== actorId) throw new Error("Account changed while loading sessions");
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
