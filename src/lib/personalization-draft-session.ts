const PDP_PREFIX = "ilwir_kit_draft:";
const GUEST_PREFIX = "ilwir_guest_kit:";
const ACTOR_KEY = "ilwir_kit_actor:v1";
const RETURN_KEY = "ilwir_kit_login_return:v1";
const RETURN_TTL_MS = 15 * 60 * 1000;

export function personalizationDraftKey(actorId: string | null, productId: string, revision: string) {
  return `${PDP_PREFIX}${actorId ?? "guest"}:${productId}:${revision}`;
}

/** Explicit PDP -> login intent only; never called by unrelated sign-in links. */
export function markPersonalizationLoginReturn(key: string | null, storage: Storage, now = Date.now()): boolean {
  try {
    storage.removeItem(RETURN_KEY);
    if (!key?.startsWith(`${PDP_PREFIX}guest:`) || storage.getItem(ACTOR_KEY) !== "guest" || !storage.getItem(key)) return false;
    storage.setItem(RETURN_KEY, JSON.stringify({ key, saved_at: now }));
    return true;
  } catch { return false; }
}

/** Run before publishing a confirmed auth transition to React consumers. */
export function reconcilePersonalizationActor(
  actorId: string | null,
  previousActorId: string | null | undefined,
  forceClear = false,
  storage?: Storage,
  now = Date.now(),
): void {
  if (!storage && typeof window === "undefined") return;
  try {
    const target = storage ?? window.sessionStorage;
    const actor = actorId ?? "guest";
    const storedActor = target.getItem(ACTOR_KEY);
    const previous = previousActorId === undefined ? storedActor : previousActorId ?? "guest";
    const changed = forceClear || (previous !== null && previous !== actor) || (storedActor !== null && storedActor !== actor);
    let transfer: { key: string; value: string } | null = null;
    if (!forceClear && previous === "guest" && storedActor === "guest" && actorId) {
      try {
        const intent = JSON.parse(target.getItem(RETURN_KEY) ?? "null");
        const prefix = `${PDP_PREFIX}guest:`;
        if (typeof intent?.key === "string" && intent.key.startsWith(prefix) &&
            /^[^:]+:[^:]+$/.test(intent.key.slice(prefix.length)) &&
            Number.isSafeInteger(intent.saved_at) && intent.saved_at <= now && now - intent.saved_at <= RETURN_TTL_MS) {
          const value = target.getItem(intent.key);
          if (value && value.length <= 5000) transfer = { key: `${PDP_PREFIX}${actor}:${intent.key.slice(prefix.length)}`, value };
        }
      } catch { /* Invalid or expired intent never transfers private input. */ }
    }
    const keys = Array.from({ length: target.length }, (_, index) => target.key(index));
    for (const key of keys) {
      if (!key) continue;
      if (key.startsWith(PDP_PREFIX) && (changed || !key.startsWith(`${PDP_PREFIX}${actor}:`))) target.removeItem(key);
      if (key.startsWith(GUEST_PREFIX) && (changed || actor !== "guest")) target.removeItem(key);
    }
    if (changed || actor !== "guest") target.removeItem(RETURN_KEY);
    target.setItem(ACTOR_KEY, actor);
    if (transfer) target.setItem(transfer.key, transfer.value);
  } catch { /* Storage denial cannot prevent sign-out or auth recovery. */ }
}
