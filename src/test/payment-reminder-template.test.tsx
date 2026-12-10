import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { render } from "@react-email/components";
import { TEMPLATES } from "@/lib/email-templates/registry";
import { categoryFor } from "@/lib/email/router";

describe("payment-reminder template", () => {
  it("is registered, transactional, and renders the pay link and real deadline", async () => {
    const t = TEMPLATES["payment-reminder"];
    expect(t).toBeTruthy();
    expect(categoryFor("payment-reminder")).toBe("transactional");
    const data = { orderNumber: "36D08D7F", payUrl: "https://securecheckout.hit-pay.com/pr/x", totalFormatted: "RM 49.00", minutesLeft: 4, customerName: "Aisha" };
    const html = await render(createElement(t.component, data));
    expect(html).toContain("https://securecheckout.hit-pay.com/pr/x");
    expect(html).toContain("#36D08D7F");
    expect(html).toContain("4 more minutes");
    expect(html).not.toMatch(/discount|% off|hurry|last chance/i);
    expect((t.subject as any)(data)).toContain("36D08D7F");
  });
});
