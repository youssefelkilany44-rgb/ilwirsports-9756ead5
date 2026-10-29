/**
 * 023 T15 (FR-015): "You're in" sheet and Share lineup.
 * Seams: the rendered sheet and the window/clipboard calls it makes.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("@/lib/i18n", async (importOriginal) => {
  // Spec 023 T20: components translate through useI18n. Give the mock the real English copy so
  // assertions keep their English text.
  const actual = await importOriginal<typeof import("@/lib/i18n")>();
  return {
    ...actual,
    useI18n: () => ({
      t: (key: string, values?: Record<string, string | number>) => actual.translate("en", key, values),
      locale: "en",
      dir: "ltr",
    }),
  };
});
import { render, screen, cleanup, waitFor, fireEvent } from "@testing-library/react";
import {
  YoureInSheet,
  ShareLineupButton,
  isWhatsAppGroupUrl,
} from "@/components/lineup/YoureInSheet";
import { buildWhatsAppListText } from "@/lib/lineup/whatsapp-list";
import { tickFor } from "@/lib/lineup/payment-tick";

const GROUP = "https://chat.whatsapp.com/AbCdEfGhIjKl";

const shareText = buildWhatsAppListText({
  title: "Futsal & Friends",
  dayLabel: "Sat 1 Nov",
  timeLabel: "8:30 PM",
  venue: "Court 2 | Bangsar",
  teams: [
    {
      name: "Team White",
      slots: [
        {
          label: "Goalkeeper",
          displayName: "Amir",
          tick: tickFor({ sessionIsFree: true, participantStatus: "joined", payment: null }),
        },
        { label: "Fixo", displayName: null, tick: null },
      ],
    },
  ],
  joinPath: "/join/futsal-friends",
  origin: "https://ilwirsports.app",
});

function baseProps(overrides: Partial<Parameters<typeof YoureInSheet>[0]> = {}) {
  return {
    sessionTitle: "Futsal & Friends",
    spotLabel: "Goalkeeper",
    tick: tickFor({ sessionIsFree: true, participantStatus: "joined", payment: null }),
    shareText,
    groupUrl: GROUP as string | null,
    onClose: vi.fn(),
    ...overrides,
  };
}

describe("023 T15 YoureInSheet", () => {
  let calls: string[];
  let writeText: ReturnType<typeof vi.fn>;
  let openSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    calls = [];
    writeText = vi.fn(async () => {
      calls.push("copy");
    });
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    openSpy = vi.fn(() => {
      calls.push("open");
      return null;
    });
    vi.stubGlobal("open", openSpy);
    window.open = openSpy as unknown as typeof window.open;
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("opens the whatsapp:// link with the encoded lineup text", () => {
    render(<YoureInSheet {...baseProps()} />);

    fireEvent.click(screen.getByRole("button", { name: "Share to WhatsApp" }));

    expect(openSpy).toHaveBeenCalledTimes(1);
    const url = openSpy.mock.calls[0][0] as string;
    expect(url).toBe(`whatsapp://send?text=${encodeURIComponent(shareText)}`);
    expect(url.startsWith("whatsapp://send?text=")).toBe(true);
    // Newlines and ampersands must be percent-encoded, not raw.
    expect(url).toContain("%0A");
    expect(url).not.toContain("\n");
    expect(decodeURIComponent(url.split("text=")[1])).toBe(shareText);
  });

  it("copies the list before it opens the group link", async () => {
    render(<YoureInSheet {...baseProps()} />);

    fireEvent.click(screen.getByRole("button", { name: "Open the group" }));

    await waitFor(() => expect(openSpy).toHaveBeenCalled());
    expect(calls).toEqual(["copy", "open"]);
    expect(writeText).toHaveBeenCalledWith(shareText);
    expect(openSpy.mock.calls[0][0]).toBe(GROUP);
  });

  it("hides the group button when there is no group link", () => {
    render(<YoureInSheet {...baseProps({ groupUrl: null })} />);

    expect(screen.queryByRole("button", { name: "Open the group" })).toBeNull();
    // Share to WhatsApp stays available without a group link.
    expect(screen.getByRole("button", { name: "Share to WhatsApp" })).toBeTruthy();
  });

  it("also hides the group button for a URL that is not a WhatsApp invite", () => {
    render(<YoureInSheet {...baseProps({ groupUrl: "https://example.com/group" })} />);
    expect(screen.queryByRole("button", { name: "Open the group" })).toBeNull();
    expect(isWhatsAppGroupUrl("https://chat.whatsapp.com/short")).toBe(false);
    expect(isWhatsAppGroupUrl(GROUP)).toBe(true);
  });

  it("still opens the group when the clipboard fails, and says so", async () => {
    writeText.mockImplementation(async () => {
      throw new Error("denied");
    });
    render(<YoureInSheet {...baseProps()} />);

    fireEvent.click(screen.getByRole("button", { name: "Open the group" }));

    await waitFor(() =>
      expect(openSpy).toHaveBeenCalledWith(GROUP, "_blank", "noopener,noreferrer"),
    );
    expect(await screen.findByText(/Couldn't copy the list/)).toBeTruthy();
    expect(screen.queryByText("List copied — paste it in the group")).toBeNull();
  });

  it("shows the copied message when the clipboard works", async () => {
    render(<YoureInSheet {...baseProps()} />);

    fireEvent.click(screen.getByRole("button", { name: "Open the group" }));

    expect(await screen.findByText("List copied — paste it in the group")).toBeTruthy();
  });

  it("ShareLineupButton copies the list and then opens WhatsApp", async () => {
    render(<ShareLineupButton shareText={shareText} />);

    fireEvent.click(screen.getByRole("button", { name: "Share lineup" }));

    await waitFor(() => expect(openSpy).toHaveBeenCalled());
    expect(calls).toEqual(["copy", "open"]);
    expect(openSpy.mock.calls[0][0]).toBe(`whatsapp://send?text=${encodeURIComponent(shareText)}`);
  });
});
