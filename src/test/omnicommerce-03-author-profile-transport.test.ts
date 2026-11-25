import { describe, expect, it, vi } from "vitest";

type EndpointContract = {
  method: "GET" | "POST";
  middleware: unknown[];
  validate: (input: unknown) => unknown;
};
const fixtures = vi.hoisted(() => ({
  guard: { name: "fixture-required-supabase-auth" },
  create: (options: { method: "GET" | "POST" }) => {
    const contract: EndpointContract = {
      method: options.method,
      middleware: [],
      validate: (value) => value,
    };
    const builder = {
      middleware(value: unknown[]) {
        contract.middleware = value;
        return builder;
      },
      inputValidator(value: (input: unknown) => unknown) {
        contract.validate = value;
        return builder;
      },
      handler() {
        return contract;
      },
    };
    return builder;
  },
}));
vi.mock("@tanstack/react-start", () => ({ createServerFn: fixtures.create }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: fixtures.guard }));

import {
  getAuthorProfileOperationFn,
  readPublicAuthorProfileFn,
} from "@/lib/article-author-profile.functions";

const request = {
  action: "save",
  id: "10000000-0000-4000-8000-000000000001",
  requestId: "10000000-0000-4000-8000-000000000002",
  expectedVersion: 3,
  document: {
    name: "Private draft contributor",
    aliases: ["Private draft contributor"],
    bio: "Unpublished fixture biography.",
    role: "Unpublished fixture title",
    expertise: [],
    sports: [],
    education: ["Unpublished fixture qualification"],
    languages: [],
    projects: [],
    portraitAssetId: null,
  },
};

describe("author profile read-only transport privacy", () => {
  it("uses authenticated POST for exact private receipt recovery payloads", () => {
    const endpoint = getAuthorProfileOperationFn as unknown as EndpointContract;
    expect(endpoint.method).toBe("POST");
    expect(endpoint.middleware).toEqual([fixtures.guard]);
    expect(endpoint.validate(request)).toEqual(request);
    const publication = {
      action: "publish",
      id: request.id,
      requestId: request.requestId,
      expectedVersion: 3,
      targetRevision: 2,
      approved: true,
      approvalNote: "Private fixture editorial approval note.",
    };
    expect(endpoint.validate(publication)).toEqual(publication);
  });

  it("keeps public profile reads anonymous but sends manual bylines with POST", () => {
    const endpoint = readPublicAuthorProfileFn as unknown as EndpointContract;
    expect(endpoint.method).toBe("POST");
    expect(endpoint.middleware).toEqual([]);
    const manual = { byline: "Unpublished manual contributor" };
    expect(endpoint.validate(manual)).toEqual(manual);
    expect(endpoint.validate({ slug: "yusuf-hatem" })).toEqual({ slug: "yusuf-hatem" });
  });
});
