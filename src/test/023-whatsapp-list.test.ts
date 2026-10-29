import { describe, expect, it } from "vitest";
import {
  buildWhatsAppListText,
  buildWhatsAppShareUrl,
  type WhatsAppListInput,
} from "../lib/lineup/whatsapp-list";

const BASE: WhatsAppListInput = {
  title: "Futsal 5v5 at Gelanggang Sukan",
  dayLabel: "Sat 1 Nov",
  timeLabel: "8:30 PM",
  venue: "Gelanggang Sukan, Shah Alam",
  hostName: "Amir",
  teams: [
    {
      name: "Team Green",
      slots: [
        { label: "Goalkeeper", displayName: "Amir", tick: { symbol: "✅", label: "Confirmed" } },
        { label: "Fixo", displayName: "Hafiz", tick: { symbol: "✅", label: "Paid" } },
        {
          label: "Ala",
          displayName: "Zul",
          tick: { symbol: "✅", label: "Pending host approval" },
        },
        { label: "Ala 2", displayName: null, tick: null },
        { label: "Pivô", displayName: "Iqbal", tick: { symbol: "⏳", label: "Awaiting payment" } },
      ],
    },
    {
      name: "Team Gold",
      slots: [
        { label: "Goalkeeper", displayName: null, tick: null },
        { label: "Fixo", displayName: null, tick: null },
        { label: "Ala", displayName: null, tick: null },
        { label: "Ala 2", displayName: null, tick: null },
        { label: "Pivô", displayName: null, tick: null },
      ],
    },
  ],
  joinPath: "/join/futsal-gelanggang-1nov",
  origin: "https://ilwirsports.app",
};

describe("FR-015 WhatsApp list text", () => {
  it("exact text snapshot", () => {
    const expected = [
      "Futsal 5v5 at Gelanggang Sukan",
      "Sat 1 Nov, 8:30 PM MYT",
      "Venue: Gelanggang Sukan, Shah Alam",
      "Hosted by: Amir",
      "",
      "Team Green",
      "  Goalkeeper  Amir ✅",
      "  Fixo  Hafiz ✅",
      "  Ala  Zul ✅ (Pending host approval)",
      "  Ala 2  open",
      "  Pivô  Iqbal ⏳ (Awaiting payment)",
      "",
      "Team Gold",
      "  Goalkeeper  open",
      "  Fixo  open",
      "  Ala  open",
      "  Ala 2  open",
      "  Pivô  open",
      "",
      "Open spots: 6",
      "",
      "Join: https://ilwirsports.app/join/futsal-gelanggang-1nov",
      "",
      "Iman • Leadership • Workrate • Ikhlas • Respect",
    ].join("\n");
    expect(buildWhatsAppListText(BASE)).toBe(expected);
  });

  it("omits the venue line when none is given, and the origin when none is given", () => {
    const text = buildWhatsAppListText({ ...BASE, venue: null, origin: undefined });
    expect(text.split("\n")).not.toContain("Venue: Gelanggang Sukan, Shah Alam");
    expect(text).toContain("Join: /join/futsal-gelanggang-1nov");
  });

  it("omits the host line when no host name is given", () => {
    const text = buildWhatsAppListText({ ...BASE, hostName: null });
    expect(text).not.toContain("Hosted by:");
  });

  it("always ends with the five pillars", () => {
    const text = buildWhatsAppListText({ ...BASE, hostName: undefined });
    expect(text.endsWith("Iman • Leadership • Workrate • Ikhlas • Respect")).toBe(true);
    expect(text).not.toContain("Brotherhood");
  });

  it("never shows a phone, email or payment reference, even when present in the input", () => {
    const leaky = {
      ...BASE,
      phone: "+60 12-345 6789",
      contact_email: "amir.private@example.com",
      payment_reference: "HP-REF-998877",
      receipt_path: "receipts/amir-secret.jpg",
      teams: BASE.teams.map((t) => ({
        ...t,
        slots: t.slots.map((s) => ({
          ...s,
          phone: "+60 12-345 6789",
          email: "amir.private@example.com",
          payment_reference: "HP-REF-998877",
        })),
      })),
    } as unknown as WhatsAppListInput;
    const text = buildWhatsAppListText(leaky);
    expect(text).not.toContain("+60");
    expect(text).not.toContain("12-345");
    expect(text).not.toMatch(/@/);
    expect(text).not.toContain("example.com");
    expect(text).not.toContain("HP-REF");
    expect(text).not.toContain("receipts/");
    expect(text).not.toContain("998877");
  });

  it("renders Arabic display names correctly", () => {
    const arabic: WhatsAppListInput = {
      ...BASE,
      teams: [
        {
          name: "Team Green",
          slots: [
            {
              label: "Goalkeeper",
              displayName: "محمد عبدالله",
              tick: { symbol: "✅", label: "Confirmed" },
            },
          ],
        },
      ],
    };
    const text = buildWhatsAppListText(arabic);
    expect(text).toContain("  Goalkeeper  محمد عبدالله ✅");
    expect(decodeURIComponent(buildWhatsAppShareUrl(text).split("?text=")[1])).toBe(text);
  });

  it("the share URL uses the whatsapp scheme with the text URL-encoded", () => {
    const text = buildWhatsAppListText(BASE);
    const url = buildWhatsAppShareUrl(text);
    expect(url.startsWith("whatsapp://send?text=")).toBe(true);
    const encoded = url.slice("whatsapp://send?text=".length);
    expect(encoded).not.toContain("\n");
    expect(encoded).not.toContain(" ");
    expect(encoded).toContain("%0A");
    expect(decodeURIComponent(encoded)).toBe(text);
  });
});
