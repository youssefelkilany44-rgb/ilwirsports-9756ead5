// @vitest-environment node
import { describe, expect, it } from "vitest";
import { buyerGuidanceResponse } from "@/lib/ucp/buyer-guidance";
import { getIlwirUcpProfile } from "@/lib/ucp/profile";
describe("public buyer guidance",()=>{
  it("keeps legacy content identical and advertises the markdown resource",async()=>{
    const markdown=buyerGuidanceResponse("GET",true);
    const legacy=buyerGuidanceResponse("GET",false);
    expect(markdown.headers.get("content-type")).toContain("text/markdown");
    expect(legacy.headers.get("content-type")).toContain("text/plain");
    expect(markdown.headers.get("x-content-type-options")).toBe("nosniff");
    const body=await markdown.text();
    expect(await legacy.text()).toBe(body);
    expect(body).toContain("meta.idempotency-key");
    expect(body).toContain("meta.ilwir-version");
    expect(body).toContain("bearer secret");
    expect(body).toContain("search_orders");
    expect(body).not.toContain("admin_select");
    expect(body).not.toContain("Authorized merchant agent guidance");
    expect(await buyerGuidanceResponse("HEAD",true).text()).toBe("");
    expect(getIlwirUcpProfile()).toMatchObject({shopper_guidance_url:"https://ilwirsports.app/ucp-skill.txt",shopper_skill_url:"https://ilwirsports.app/skill.md"});
  });
});