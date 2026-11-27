/** Account-scoped, device-local identity with an explicit pending server baseline.
 * Server schema remains unchanged; cross-device resume retains legacy index behavior.
 */
export type DuaResume = { category: string; index: number; id: string | null };
type ResumeStorage = Pick<Storage, "getItem" | "setItem">;
type StoredResume = DuaResume & { pendingBase?: Omit<DuaResume, "id"> };
function browserStorage(): ResumeStorage | null {
  try { return typeof window === "undefined" ? null : window.localStorage; } catch { return null; }
}
function key(actor: string): string { return "ilwir.deen.dua.resume.v1:" + encodeURIComponent(actor); }
function position(category: string | null | undefined, index: number | null | undefined) {
  return { category: category || "all", index: Number.isSafeInteger(index) && (index as number) >= 0 ? index as number : 0 };
}
function matches(a: unknown, b: {category:string;index:number}): boolean {
  return !!a && typeof a === "object" && "category" in a && "index" in a && a.category === b.category && a.index === b.index;
}
function getStored(actor: string, storage: ResumeStorage): StoredResume | null {
  try {
    const value = JSON.parse(storage.getItem(key(actor)) ?? "null");
    if (!value || typeof value.category !== "string" || !value.category || !Number.isSafeInteger(value.index) || value.index < 0 || (value.id !== null && (typeof value.id !== "string" || !value.id || value.id.length > 128))) return null;
    return value as StoredResume;
  } catch { return null; }
}
export function readDuaResume(actor: string, category: string | null | undefined, index: number | null | undefined, storage = browserStorage()): DuaResume {
  const base = position(category,index);
  const fallback = { ...base, id:null };
  if (!actor || !storage) return fallback;
  const value = getStored(actor,storage);
  if (!value) return fallback;
  if (matches(value,base)) {
    // A server read can acknowledge a save completed before a reload.
    if (value.pendingBase) writeDuaResume(actor,value,storage);
    return {category:value.category,index:value.index,id:value.id};
  }
  if (matches(value.pendingBase,base)) return {category:value.category,index:value.index,id:value.id};
  return fallback;
}
function store(actor: string, value: StoredResume, storage: ResumeStorage | null): void {
  if (!actor || !storage || !value.category || !Number.isSafeInteger(value.index) || value.index < 0) return;
  try { storage.setItem(key(actor), JSON.stringify({ category: value.category, index: value.index, id: typeof value.id === "string" && value.id.length <= 128 ? value.id : null, ...(value.pendingBase ? {pendingBase:value.pendingBase} : {}) })); } catch { /* optional device preference */ }
}
export function writeDuaResume(actor: string, value: DuaResume, storage = browserStorage()): void {
  store(actor,{category:value.category,index:value.index,id:value.id},storage);
}
export function writePendingDuaResume(actor: string, value: DuaResume, serverCategory: string | null | undefined, serverIndex: number | null | undefined, storage = browserStorage()): void {
  store(actor,{category:value.category,index:value.index,id:value.id,pendingBase:position(serverCategory,serverIndex)},storage);
}
export function acknowledgeDuaResume(actor: string, category: string, index: number, storage = browserStorage()): void {
  if (!actor || !storage) return;
  const value = getStored(actor,storage);
  if (!value) return;
  if (matches(value,{category,index})) {
    writeDuaResume(actor,value,storage);
  } else if (value.pendingBase) {
    // A serialized earlier save may finish while a newer local choice is pending.
    // Advance its known server baseline without replacing its selected identity.
    store(actor,{category:value.category,index:value.index,id:value.id,pendingBase:position(category,index)},storage);
  }
}
