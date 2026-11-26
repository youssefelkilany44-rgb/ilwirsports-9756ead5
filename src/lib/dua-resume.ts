/** Stable device-local identity, reconciled with the existing server resume fields.
 * A different account or newer server position never inherits this preference.
 * Server schema remains unchanged; cross-device resume retains legacy index behavior.
 */
export type DuaResume = { category: string; index: number; id: string | null };
type ResumeStorage = Pick<Storage, "getItem" | "setItem">;
function browserStorage(): ResumeStorage | null {
  try { return typeof window === "undefined" ? null : window.localStorage; } catch { return null; }
}
function key(actor: string): string { return "ilwir.deen.dua.resume.v1:" + encodeURIComponent(actor); }
export function readDuaResume(actor: string, category: string | null | undefined, index: number | null | undefined, storage = browserStorage()): DuaResume {
  const base = { category: category || "all", index: Number.isSafeInteger(index) && (index as number) >= 0 ? index as number : 0, id: null };
  if (!actor || !storage) return base;
  try {
    const value = JSON.parse(storage.getItem(key(actor)) ?? "null");
    if (value?.category === base.category && value.index === base.index && typeof value.id === "string" && value.id.length > 0 && value.id.length <= 128) return { ...base, id: value.id };
  } catch { /* invalid or unavailable device preference: retain server position */ }
  return base;
}
export function writeDuaResume(actor: string, value: DuaResume, storage = browserStorage()): void {
  if (!actor || !storage || !value.category || !Number.isSafeInteger(value.index) || value.index < 0) return;
  try { storage.setItem(key(actor), JSON.stringify({ category: value.category, index: value.index, id: typeof value.id === "string" && value.id.length <= 128 ? value.id : null })); } catch { /* optional device preference */ }
}
