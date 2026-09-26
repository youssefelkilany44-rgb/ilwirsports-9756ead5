import { expect, it, vi } from "vitest";
import { readGuestPersonalizationDraft, saveGuestPersonalizationDraft } from "@/lib/guest-personalization-draft";

const variant = "11111111-1111-1111-1111-111111111111";
const nonce = "22222222-2222-2222-2222-222222222222";
const input = { variant_id: variant, slug: "ilwir-obsidian-energy", quantity: 1,
  customization: { config_revision: "33333333-3333-3333-3333-333333333333",
    values: { personalization_mode: "name_number", printed_name: "YUSUF", player_number: "07" } } };

it("keeps guest print details in tab storage, not the URL identifier", () => {
  const values = new Map<string, string>();
  const storage = { setItem: (key: string, value: string) => { values.set(key, value); },
    getItem: (key: string) => values.get(key) ?? null };
  expect(saveGuestPersonalizationDraft(input, storage, nonce, 1000)).toBe(nonce);
  expect(nonce).not.toContain("YUSUF");
  expect(readGuestPersonalizationDraft(nonce, variant, storage, 2000)?.customization.values.player_number)
    .toBe("07");
  expect(readGuestPersonalizationDraft(nonce, "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", storage, 2000))
    .toBeNull();
  expect(readGuestPersonalizationDraft(nonce, variant, storage, 1000 + 24 * 60 * 60 * 1000 + 1))
    .toBeNull();
});

it("fails closed if storage is unavailable or the draft is malformed", () => {
  expect(saveGuestPersonalizationDraft(input, { setItem: vi.fn(() => { throw new Error("denied"); }) }, nonce))
    .toBeNull();
  expect(readGuestPersonalizationDraft(nonce, variant, { getItem: () => "{}" })).toBeNull();
});
