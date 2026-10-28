/**
 * 026 / lane N5 / T051 — the WhatsApp opt-in row on Settings → Notifications.
 *
 * Executed against the real component, with only the Supabase client and the
 * signed-in user stubbed. What it pins:
 *
 *   - the switch is off unless a stored row says otherwise, and it is disabled
 *     while the row is still loading or the read failed;
 *   - a player whose phone is not verified cannot switch it on, and the row
 *     offers the verification step instead of a dead toggle;
 *   - the write is an upsert on `user_id` carrying exactly the boolean, and a
 *     failed write puts the switch back where it was;
 *   - Settings actually mounts the row (source pin), so this is not a component
 *     nobody renders.
 *
 * Evidence class: LOCAL_TESTED (happy-dom). Not a browser or production check.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const h = vi.hoisted(() => ({
  userId: "user-1" as string | null,
  pref: { data: null as { opted_in: boolean } | null, error: null as { message: string } | null },
  profile: {
    data: null as { phone_verified_at: string | null } | null,
    error: null as { message: string } | null,
  },
  hold: false,
  upserts: [] as { table: string; payload: unknown; options: unknown }[],
  upsertError: null as { message: string } | null,
}));

vi.mock("@/hooks/use-user-id", () => ({ useUserId: () => h.userId }));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => {
      const builder = {
        select: () => builder,
        eq: () => builder,
        maybeSingle: () => {
          if (h.hold) return new Promise(() => {});
          return Promise.resolve(table === "whatsapp_preferences" ? h.pref : h.profile);
        },
        upsert: (payload: unknown, options: unknown) => {
          h.upserts.push({ table, payload, options });
          return Promise.resolve({ error: h.upsertError });
        },
      };
      return builder;
    },
  },
}));

vi.mock("sonner", () => ({
  toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }),
}));

import { toast } from "sonner";
import { WhatsAppOptInRow, WHATSAPP_OPT_IN_LABEL } from "@/components/settings/WhatsAppOptInRow";

function getSwitch() {
  return screen.getByRole("switch", { name: WHATSAPP_OPT_IN_LABEL }) as HTMLButtonElement;
}

const VERIFIED = { data: { phone_verified_at: "2026-09-01T10:00:00Z" }, error: null };

beforeEach(() => {
  h.userId = "user-1";
  h.hold = false;
  h.pref = { data: null, error: null };
  h.profile = VERIFIED;
  h.upserts = [];
  h.upsertError = null;
  vi.mocked(toast.success).mockClear();
  vi.mocked(toast.error).mockClear();
});

afterEach(cleanup);

describe("T051 WhatsApp opt-in row", () => {
  it("is disabled and says it is still checking while the row loads", () => {
    h.hold = true;
    render(<WhatsAppOptInRow />);
    expect(getSwitch().disabled).toBe(true);
    expect(getSwitch().getAttribute("aria-checked")).toBe("false");
    expect(screen.getByText(/checking your phone number/i)).toBeTruthy();
  });

  it("is off when no row exists — an absent row is not consent", async () => {
    render(<WhatsAppOptInRow />);
    await waitFor(() => expect(getSwitch().disabled).toBe(false));
    expect(getSwitch().getAttribute("aria-checked")).toBe("false");
    expect(screen.getByText(/off unless you turn it on/i)).toBeTruthy();
  });

  it("reflects a stored opt-in", async () => {
    h.pref = { data: { opted_in: true }, error: null };
    render(<WhatsAppOptInRow />);
    await waitFor(() => expect(getSwitch().getAttribute("aria-checked")).toBe("true"));
    expect(getSwitch().disabled).toBe(false);
  });

  it("cannot be turned on until the phone is verified, and offers the verification step", async () => {
    h.profile = { data: { phone_verified_at: null }, error: null };
    render(<WhatsAppOptInRow />);
    await waitFor(() => expect(screen.getByText(/verify your phone number first/i)).toBeTruthy());

    expect(getSwitch().disabled).toBe(true);
    fireEvent.click(getSwitch());
    expect(h.upserts).toHaveLength(0);

    const link = screen.getByRole("link", { name: /verify your phone/i });
    expect(link.getAttribute("href")).toBe("/onboarding?section=phone");
  });

  it("writes an upsert on user_id with the exact boolean when turned on", async () => {
    render(<WhatsAppOptInRow />);
    await waitFor(() => expect(getSwitch().disabled).toBe(false));

    fireEvent.click(getSwitch());

    await waitFor(() => expect(h.upserts).toHaveLength(1));
    expect(h.upserts[0]).toEqual({
      table: "whatsapp_preferences",
      payload: { user_id: "user-1", opted_in: true },
      options: { onConflict: "user_id" },
    });
    await waitFor(() => expect(getSwitch().getAttribute("aria-checked")).toBe("true"));
    expect(vi.mocked(toast.success)).toHaveBeenCalledWith("WhatsApp links on");
  });

  it("writes opted_in false when turned off", async () => {
    h.pref = { data: { opted_in: true }, error: null };
    render(<WhatsAppOptInRow />);
    await waitFor(() => expect(getSwitch().getAttribute("aria-checked")).toBe("true"));

    fireEvent.click(getSwitch());

    await waitFor(() => expect(h.upserts).toHaveLength(1));
    expect(h.upserts[0].payload).toEqual({ user_id: "user-1", opted_in: false });
    await waitFor(() => expect(getSwitch().getAttribute("aria-checked")).toBe("false"));
  });

  it("puts the switch back when the write fails", async () => {
    h.upsertError = { message: "permission denied" };
    render(<WhatsAppOptInRow />);
    await waitFor(() => expect(getSwitch().disabled).toBe(false));

    fireEvent.click(getSwitch());

    await waitFor(() => expect(vi.mocked(toast.error)).toHaveBeenCalled());
    expect(getSwitch().getAttribute("aria-checked")).toBe("false");
    expect(vi.mocked(toast.success)).not.toHaveBeenCalled();
  });

  it("stays disabled and honest when the read fails", async () => {
    h.pref = { data: null, error: { message: "permission denied" } };
    render(<WhatsAppOptInRow />);
    await waitFor(() => expect(screen.getByText(/couldn't load this setting/i)).toBeTruthy());
    expect(getSwitch().disabled).toBe(true);
  });

  it("is mounted in Settings → Notifications", () => {
    const route = readFileSync(
      join(process.cwd(), "src/routes/settings.notifications.tsx"),
      "utf8",
    );
    expect(route).toContain(
      'import { WhatsAppOptInRow } from "@/components/settings/WhatsAppOptInRow";',
    );
    expect(route).toMatch(
      /<SettingsGroup title="WhatsApp" icon=\{MessageCircle\}>\s*<WhatsAppOptInRow \/>/,
    );
  });
});
