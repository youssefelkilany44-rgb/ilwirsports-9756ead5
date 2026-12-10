/**
 * R2 review-request email (owner spec 2026-12-06):
 * - tappable star row deep-links with the rating preselected;
 * - a GET link never creates a review (creation is POST-only);
 * - no AMP / in-email forms;
 * - the existing unused free-reward code rides along when present;
 * - product-generic framing with a "Popular right now" rail.
 */
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { render } from "@react-email/components";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { TEMPLATES } from "@/lib/email-templates/registry";
import { categoryFor } from "@/lib/email/router";

const data = {
  orderId: "c3d12a6c-1111-2222-3333-444455556666",
  productId: "00000000-0000-0000-0000-000000000001",
  productTitle: "Obsidian Energy — Match-Day Boost",
  productSlug: "obsidian-energy",
  customerName: "Aisha",
  isFreeClaim: false,
  isDigital: false,
  reward: { percent: 10, code: "ILWIR-ABC234", expiresAt: "2026-12-20T00:00:00.000Z" },
  topProducts: [
    { name: "Momentum 2x XP", slug: "momentum-2x-xp" },
    { name: "Match Ball Pro", slug: "match-ball-pro" },
  ],
};

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

describe("R2 product-review-request email", () => {
  it("is registered and transactional", () => {
    expect(TEMPLATES["product-review-request"]).toBeTruthy();
    expect(categoryFor("product-review-request")).toBe("transactional");
  });

  it("renders five star links that preselect the rating via the deep link", async () => {
    const t = TEMPLATES["product-review-request"];
    const html = await render(createElement(t.component, data));
    for (const n of [1, 2, 3, 4, 5]) {
      expect(html).toContain(`rating=${n}`);
    }
    expect(html).toContain(`order=${data.orderId}`);
    expect(html).toContain(`review=${data.productId}`);
    expect(html).toContain("+10 XP");
  });

  it("is product-generic and carries the reward code plus the popular rail", async () => {
    const t = TEMPLATES["product-review-request"];
    expect((t.subject as any)(data)).toBe("How was your ILWIR order? (+10 XP)");
    const html = await render(createElement(t.component, data));
    expect(html).toContain("How was your order?");
    expect(html).toContain("ILWIR-ABC234");
    expect(html).toMatch(/10(<!--\s*-->)?%/);
    expect(html).toContain("Popular right now");
    expect(html).toContain("Momentum 2x XP");
    expect(html).toContain("/product/momentum-2x-xp");
  });

  it("hides the reward block and rail when the recipient has neither", async () => {
    const t = TEMPLATES["product-review-request"];
    const html = await render(
      createElement(t.component, { ...data, reward: null, topProducts: [] }),
    );
    expect(html).not.toContain("reward is still waiting");
    expect(html).not.toContain("Popular right now");
  });

  it("uses no in-email form and no AMP - a GET link never creates a review", async () => {
    const t = TEMPLATES["product-review-request"];
    const html = await render(createElement(t.component, data));
    expect(html).not.toMatch(/<form/i);
    expect(html).not.toMatch(/amp-form|amp4email|⚡/i);
    // Review creation is POST-only through the server function.
    const fns = read("src/lib/store-reviews.functions.ts");
    expect(fns).toContain('export const submitProductReview = createServerFn({ method: "POST" })');
    // The orders page only READS the deep-link params; it never writes.
    const orders = read("src/routes/orders.tsx");
    expect(orders).toContain('sp.get("rating")');
    expect(orders).not.toContain("submitProductReview(");
  });

  it("hook waits for delivery on physical orders and wires the unused reward code", () => {
    const hook = read("src/routes/api/public/hooks/product-review-reminders.ts");
    expect(hook).toContain("delivered_at");
    expect(hook).toContain("20 * HOUR");
    expect(hook).toContain("4 * HOUR");
    expect(hook).toContain("commerce_free_reward_grants");
    expect(hook).toContain("commerce_welcome_blocking_orders_v1");
    expect(hook).toContain("fetchRewardShowcase(3)");
    expect(hook).toContain("product-review-invite:");
    // Cron-auth POST handler only; no GET handler that could send mail.
    expect(hook).toContain("POST: async");
    expect(hook).not.toContain("GET: async");
  });
});
