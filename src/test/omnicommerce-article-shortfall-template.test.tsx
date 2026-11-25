import { describe, expect, it } from "vitest";
import { render } from "@react-email/render";
import { template } from "@/lib/email-templates/article-agent-shortfall";

describe("Article Brain private shortfall email", () => {
  it("renders the actual day and distinct publication and verification counts", async () => {
    const html = await render(<template.component {...template.previewData} />);
    expect(html).toContain("Article Brain publication shortfall for 2026-11-25 MYT");
    expect(html).toContain("Distinct first publications:");
    expect(html).toContain("Public verification shortfall:");
    expect(html).toContain("provider acceptance is not a delivery receipt");
    expect(html).not.toContain("undefined");
  });
  it("keeps an incomplete preview readable without inventing a publication day", async () => {
    const html = await render(<template.component />);
    expect(html).toContain("Article Brain publication shortfall for closed day MYT");
    expect(html).not.toContain("undefined");
    expect(html).toContain("Private administrator operations alert");
  });
});
