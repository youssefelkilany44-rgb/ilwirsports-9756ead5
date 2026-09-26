import { getClientUserId } from "@/lib/require-auth-client";
import { readForSessionActor } from "@/lib/session-query-actor";
import type { getMySportPrefs } from "@/lib/sport-prefs.functions";

export type SportPrefsResponse = Awaited<ReturnType<typeof getMySportPrefs>>;
export const sportPrefsKey = (actor: string | null | undefined) => ["my-sport-prefs", actor ?? null] as const;

export function assertSportPrefsActor(actor: string | null | undefined): asserts actor is string {
  if (!actor || getClientUserId() !== actor) throw new Error("Your account changed. Please try again.");
}

export async function readSportPreferences(actor: string | null, request: () => Promise<SportPrefsResponse>) {
  assertSportPrefsActor(actor);
  return readForSessionActor(actor, async () => {
    const result = await request();
    if (result.actorId !== actor) throw new Error("Your account changed. Please try again.");
    return result;
  });
}
