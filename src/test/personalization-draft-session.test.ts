import { beforeEach, describe, expect, it, vi } from "vitest";
import { markPersonalizationLoginReturn, personalizationDraftKey, reconcilePersonalizationActor } from "@/lib/personalization-draft-session";

const key = (actor: string | null, product = "product") => personalizationDraftKey(actor, product, "revision");
const kit = JSON.stringify({ version: 1, values: { printed_name: "YUSUF", player_number: "07" }, variant_id: "large", quantity: 2 });
const storage = window.sessionStorage;
const now = 1_000_000;

beforeEach(() => storage.clear());

describe("private kit draft actor lifecycle", () => {
  it("preserves same-actor refresh and unrelated storage, clearing other-actor drafts", () => {
    storage.setItem(key("A"), kit);
    storage.setItem(key("B"), "private B");
    storage.setItem(key(null), "guest");
    storage.setItem("unrelated", "keep");
    reconcilePersonalizationActor("A", undefined, false, storage);
    reconcilePersonalizationActor("A", "A", false, storage);
    expect(storage.getItem(key("A"))).toBe(kit);
    expect(storage.getItem(key("B"))).toBeNull();
    expect(storage.getItem(key(null))).toBeNull();
    expect(storage.getItem("unrelated")).toBe("keep");
  });

  it("never resurrects A's print through A -> B -> A", () => {
    reconcilePersonalizationActor("A", undefined, false, storage);
    storage.setItem(key("A"), kit);
    storage.setItem("ilwir_guest_kit:nonce", "private guest");
    reconcilePersonalizationActor("B", "A", false, storage);
    storage.setItem(key("B"), kit);
    reconcilePersonalizationActor("A", "B", false, storage);
    expect(storage.getItem(key("A"))).toBeNull();
    expect(storage.getItem(key("B"))).toBeNull();
    expect(storage.getItem("ilwir_guest_kit:nonce")).toBeNull();
  });

  it("transfers only one explicitly selected same-tab guest draft, once, preserving 07", () => {
    reconcilePersonalizationActor(null, undefined, false, storage);
    storage.setItem(key(null), kit);
    storage.setItem(key(null, "other"), "other private draft");
    storage.setItem("ilwir_guest_kit:nonce", "checkout draft");
    expect(markPersonalizationLoginReturn(key(null), storage, now)).toBe(true);
    reconcilePersonalizationActor("A", null, false, storage, now + 1);
    expect(storage.getItem(key("A"))).toBe(kit);
    expect(storage.getItem(key("A", "other"))).toBeNull();
    expect(storage.getItem(key(null))).toBeNull();
    expect(storage.getItem("ilwir_guest_kit:nonce")).toBeNull();
    expect(storage.getItem("ilwir_kit_login_return:v1")).toBeNull();
    reconcilePersonalizationActor(null, "A", true, storage, now + 2);
    reconcilePersonalizationActor("B", null, false, storage, now + 3);
    expect(storage.getItem(key("B"))).toBeNull();
  });

  it("does not transfer on an unrelated login", () => {
    reconcilePersonalizationActor(null, undefined, false, storage);
    storage.setItem(key(null), kit);
    reconcilePersonalizationActor("A", null, false, storage);
    expect(storage.getItem(key("A"))).toBeNull();
    expect(storage.getItem(key(null))).toBeNull();
  });

  it.each([now - 900001, now + 1, "bad"])("rejects an expired, future or invalid login intent (%s)", (saved_at) => {
    reconcilePersonalizationActor(null, undefined, false, storage);
    storage.setItem(key(null), kit);
    storage.setItem("ilwir_kit_login_return:v1", JSON.stringify({ key: key(null), saved_at }));
    reconcilePersonalizationActor("A", null, false, storage, now);
    expect(storage.getItem(key("A"))).toBeNull();
  });

  it("consumes the intent even on explicit sign-out while already anonymous", () => {
    reconcilePersonalizationActor(null, undefined, false, storage);
    storage.setItem(key(null), kit);
    markPersonalizationLoginReturn(key(null), storage, now);
    reconcilePersonalizationActor(null, null, true, storage, now);
    expect(storage.getItem(key(null))).toBeNull();
    expect(storage.getItem("ilwir_kit_login_return:v1")).toBeNull();
  });

  it("requires a real guest draft and refuses a member key", () => {
    reconcilePersonalizationActor("A", undefined, false, storage);
    storage.setItem(key("A"), kit);
    expect(markPersonalizationLoginReturn(key("A"), storage, now)).toBe(false);
    expect(markPersonalizationLoginReturn(key(null), storage, now)).toBe(false);
  });

  it("cannot block auth on storage denial and cleans stale storage after recovery", () => {
    reconcilePersonalizationActor("A", undefined, false, storage);
    storage.setItem(key("A"), kit);
    const denied = { getItem: vi.fn(() => { throw new Error("denied"); }) } as unknown as Storage;
    expect(() => reconcilePersonalizationActor("B", "A", false, denied)).not.toThrow();
    reconcilePersonalizationActor("A", "B", false, storage);
    expect(storage.getItem(key("A"))).toBeNull();
  });
});
