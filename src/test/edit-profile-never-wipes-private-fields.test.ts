/**
 * 2026-10-12, live (CRITICAL): migration 20260718033000 was never applied,
 * so `get_my_profile_sensitive_fields` does not exist in production. Edit
 * profile ignored that RPC error, loaded gender + phone as blank, and Save
 * wrote `gender: null, phone: null`. A player who only changed their display
 * name wiped their gender (which gates gender-restricted sessions) and phone.
 *
 * Two guards: a failed private read is an error (never "blank"), and Save
 * only sends a private field the player actually changed.
 */
import { describe, expect, it, vi } from "vitest";

const sb = vi.hoisted(() => ({ rpc: vi.fn(), profile: { data: { id: "u-1", display_name: "A", username: "a", avatar_url: null, bio: null, is_verified: false }, error: null as unknown } }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => { const q: any = { select: () => q, eq: () => q, maybeSingle: async () => sb.profile }; return q; },
    rpc: sb.rpc,
  },
}));
vi.mock("@/lib/require-auth-client", () => ({ getClientUserId: () => "u-1" }));

import { fetchMyProfile, buildProfileUpdate } from "@/routes/settings.account.edit";

describe("Edit profile never wipes gender/phone after a failed read", () => {
  it("a failed private-fields RPC throws instead of returning blank gender/phone", async () => {
    sb.rpc.mockResolvedValue({ data: null, error: { message: "Could not find the function public.get_my_profile_sensitive_fields" } });
    await expect(fetchMyProfile()).rejects.toThrow(/profile/i);
  });

  it("NEGATIVE CONTROL: a working RPC loads gender and phone", async () => {
    sb.rpc.mockResolvedValue({ data: [{ gender: "female", phone: "+60123456789" }], error: null });
    const p = await fetchMyProfile();
    expect(p?.gender).toBe("female");
    expect(p?.phone).toBe("+60123456789");
  });

  it("Save omits gender and phone when the player did not change them", () => {
    const patch = buildProfileUpdate(
      { displayName: "New name", username: "a", bio: "", gender: "", phone: "" },
      { gender: null, phone: null },
    );
    expect(patch).toEqual({ display_name: "New name", bio: null });
    expect("username" in patch).toBe(false);
    expect("gender" in patch).toBe(false);
    expect("phone" in patch).toBe(false);
  });

  it("Save sends a private field the player did change", () => {
    const patch = buildProfileUpdate(
      { displayName: "A", username: "a", bio: "", gender: "male", phone: "+60111111111" },
      { gender: null, phone: "+60122222222" },
    );
    expect(patch.gender).toBe("male");
    expect(patch.phone).toBe("+60111111111");
  });
});
