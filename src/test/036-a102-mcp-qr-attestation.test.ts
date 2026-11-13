import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { validSplitHalvesAttestationRequest } from "@/lib/sessions/split-halves-attestation.server";

const host="00000000-0000-4000-8000-000000000001";
const session="00000000-0000-4000-8000-000000000099";

describe("A102 trusted QR attestation and guided MCP compatibility", () => {
  it("requires an authenticated host UUID and a correct action/session scope", () => {
    const create = {
      actorUserId: host,
      action: "create" as const,
      paymentQrUrl: "https://example.com/qr.png",
      fullAmountCents: 1800,
      requestArgs: {p_data:{title:"QA"}},
    };
    expect(validSplitHalvesAttestationRequest(create)).toBe(true);
    expect(validSplitHalvesAttestationRequest({...create,actorUserId:"not-a-user"})).toBe(false);
    expect(validSplitHalvesAttestationRequest({...create,sessionId:session})).toBe(false);
    expect(validSplitHalvesAttestationRequest({...create,action:"edit"})).toBe(false);
    expect(validSplitHalvesAttestationRequest({...create,action:"edit",sessionId:session})).toBe(true);
  });
  it("refuses bogus, absent and fractional payment amounts", () => {
    const req = {actorUserId:host,action:"create" as const,paymentQrUrl:null,fullAmountCents:0,requestArgs:{p_data:{title:"QA"}}};
    expect(validSplitHalvesAttestationRequest(req)).toBe(true);
    expect(validSplitHalvesAttestationRequest({...req,fullAmountCents:1800})).toBe(false);
    expect(validSplitHalvesAttestationRequest({...req,fullAmountCents:1.5})).toBe(false);
    expect(validSplitHalvesAttestationRequest({...req,fullAmountCents:100001})).toBe(false);
    expect(validSplitHalvesAttestationRequest({...req,requestArgs:null as never})).toBe(false);
  });
  it("routes paid create and existing edit through single-use attested RPCs", () => {
    const create = readFileSync("src/lib/sessions.functions.ts","utf8");
    const edit = readFileSync("src/lib/sessions/split-halves-edit.functions.ts","utf8");
    const issue = readFileSync("src/lib/sessions/split-halves-attestation.server.ts","utf8");
    expect(create).toContain('create_session_with_split_halves_attested');
    expect(edit).toContain('update_session_split_halves_attested');
    expect(create).toContain('action: "create"');
    expect(edit).toContain('action: "edit"');
    expect(issue).toContain("assertOwnedStaticDuitNowQr");
    expect(issue).toContain('"session_split_halves_attestations"');
    expect(issue).not.toContain("service_role_key");
  });
  it("MCP join exposes prices and requires explicit selection when release enables", () => {
    const mcp=readFileSync("src/lib/mcp/tools/join-session-with-confirmation.ts","utf8");
    expect(mcp).toContain("halves_selected: z.number().int()");
    expect(mcp).toContain("SPLIT_HALVES_RELEASE_ENABLED");
    expect(mcp).toContain("split_halves_options: packages");
    expect(mcp).toContain("package_required");
    expect(mcp).toContain('rpc("join_session_split_halves"');
    expect(mcp).toContain('rpc("join_session"');
    expect(mcp).toContain("dueCents");
    const host=readFileSync("src/lib/mcp/tools/host-create-session.ts","utf8");
    const editor=readFileSync("src/lib/mcp/tools/host-set-split-halves.ts","utf8");
    const registry=readFileSync("src/lib/mcp/index.ts","utf8");
    expect(host).toContain("split_halves_tiers: z.array");
    expect(host).toContain("splitHalvesConfigSchema.safeParse");
    expect(host).toContain("split_halves:splitConfig");
    expect(editor).toContain("saveHostedSplitHalvesForActor");
    expect(editor).toContain("redeemConfirmTokens");
    expect(registry).toContain("hostSetSplitHalvesTool,");
  });
});
