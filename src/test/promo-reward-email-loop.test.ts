import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { buildReminderMessage, reminderCampaignId } from "@/lib/store/free-reward-14d-email.server";

describe("free reward 14d email loop", () => {
  it("campaign id is a stable uuid per grant+cycle", () => {
    const a = reminderCampaignId("11111111-1111-1111-1111-111111111111", 1);
    expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(a).toBe(reminderCampaignId("11111111-1111-1111-1111-111111111111", 1));
    expect(a).not.toBe(reminderCampaignId("11111111-1111-1111-1111-111111111111", 2));
  });
  it("email carries the code, percent, expiry and the photo showcase", () => {
    const m = buildReminderMessage(
      { percent: 10, code: "ILWIR-ABC234", expires_at: "2027-01-10T00:00:00Z" },
      {
        featured: [
          {
            name: "Obsidian <Kit>",
            slug: "ilwir-obsidian-energy",
            imageUrl: "https://ilwirsports.app/store/ilwir-home-kit/signal-jersey.png",
            alt: "Signal Jersey",
          },
        ],
        powerUpNames: ["Momentum — 2× XP"],
      },
      { html: "<i>f</i>", text: "f" },
    );
    expect(m.html).toContain("ILWIR-ABC234");
    expect(m.text).toContain("ILWIR-ABC234");
    expect(m.html).toContain("Obsidian &lt;Kit&gt;");
    expect(m.text).toContain("/product/ilwir-obsidian-energy");
    // Photos for products, gold framing, and a text-only power-up mention.
    expect(m.html).toContain("https://ilwirsports.app/store/ilwir-home-kit/signal-jersey.png");
    expect(m.html).toContain("XP power-ups: Momentum");
    expect(m.text).toContain("Momentum — 2× XP");
  });
  it("email without a showcase still carries the code and no photo block", () => {
    const m = buildReminderMessage(
      { percent: 10, code: "ILWIR-XYZ789", expires_at: "2027-01-10T00:00:00Z" },
      { featured: [], powerUpNames: [] },
      { html: "<i>f</i>", text: "f" },
    );
    expect(m.html).toContain("ILWIR-XYZ789");
    expect(m.html).not.toContain("<img");
    expect(m.html).not.toContain("XP power-ups");
  });
  it("guest path rejects XP-level codes and placeholder no longer leaks one", () => {
    const f = readFileSync("src/lib/orders.functions.ts", "utf8");
    expect(f).toMatch(/REWARDS_CATALOG\.some\(\(r\) => r\.code\.toUpperCase\(\) === code\)/);
    expect(readFileSync("src/routes/checkout.guest.tsx", "utf8")).not.toContain('placeholder="ILWIR10"');
  });
});

describe("email preheader", () => {
  it("templates no longer use the padded react-email Preview", async () => {
    const { readdirSync, readFileSync: rf } = await import("node:fs");
    for (const f of readdirSync("src/lib/email-templates").filter((x) => x.endsWith(".tsx"))) {
      const src = rf(`src/lib/email-templates/${f}`, "utf8");
      if (src.includes("<Preview")) expect(src, f).not.toMatch(/Preview[^}]*\}\s*from "@react-email\/components"/s);
    }
  });
});
