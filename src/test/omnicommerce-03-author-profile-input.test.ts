import { describe, expect, it } from "vitest";
import {
  authorProfileDraftSchema,
  authorProfileMutationSchema,
  publicAuthorProfileSchema,
  assertAuthorProfileIdentity,
  safeAuthorPortrait,
  AUTHOR_FOUNDER_PORTRAIT,
  noAuthorPortrait,
} from "@/lib/article-author-profile";

const draft = {
  name: "QA Contributor",
  aliases: ["QA Contributor"],
  bio: "Supplied biography.",
  role: "",
  expertise: [],
  sports: [],
  education: [],
  languages: [],
  projects: [],
  portraitAssetId: null,
};
const founder = { ...draft, name: "Yusuf Hatem", aliases: ["Yusuf Hatem", "Yusuf Kilany"] };
const identity = { slug: "yusuf-hatem", kind: "person" as const, seededKey: "founder" as const };
const portrait = {
  source: "legacy" as const,
  url: AUTHOR_FOUNDER_PORTRAIT,
  assetId: null,
  sha256: null,
  mime: "image/jpeg" as const,
};

describe("author profile input and public projection", () => {
  it("requires a real supplied canonical name in the exact byline list", () => {
    expect(authorProfileDraftSchema.safeParse({ ...draft, name: "" }).success).toBe(false);
    expect(
      authorProfileDraftSchema.safeParse({ ...draft, aliases: ["Someone else"] }).success,
    ).toBe(false);
    expect(authorProfileDraftSchema.parse(draft)).toEqual(draft);
  });
  it("refuses case-folded alias collisions, control characters and unknown credentials fields", () => {
    expect(
      authorProfileDraftSchema.safeParse({
        ...draft,
        aliases: ["QA Contributor", "qa contributor"],
      }).success,
    ).toBe(false);
    expect(authorProfileDraftSchema.safeParse({ ...draft, name: "QA\nContributor" }).success).toBe(
      false,
    );
    expect(authorProfileDraftSchema.safeParse({ ...draft, externallyVerified: true }).success).toBe(
      false,
    );
  });
  it.each([
    { name: "Another person" },
    { aliases: ["Yusuf Hatem"] },
    { portraitAssetId: "10000000-0000-4000-8000-000000000001" },
  ])("protects the founder's identity on every draft", (patch) => {
    expect(() => assertAuthorProfileIdentity(identity, { ...founder, ...patch }, portrait)).toThrow(
      "protected_identity",
    );
  });
  it("retains the canonical founder name, historical alias and exact portrait", () => {
    expect(() => assertAuthorProfileIdentity(identity, founder, portrait)).not.toThrow();
    expect(() => assertAuthorProfileIdentity(identity, founder, noAuthorPortrait)).toThrow(
      "protected_identity",
    );
  });
  it("does not assign personal credentials or a founder portrait to Editorial", () => {
    const editorial = { ...draft, name: "ILWIR Editorial", aliases: ["ILWIR Editorial"] };
    const organization = {
      slug: "ilwir-editorial",
      kind: "organization" as const,
      seededKey: "editorial" as const,
    };
    expect(() =>
      assertAuthorProfileIdentity(organization, editorial, noAuthorPortrait),
    ).not.toThrow();
    expect(() =>
      assertAuthorProfileIdentity(
        organization,
        { ...editorial, role: "Engineer" },
        noAuthorPortrait,
      ),
    ).toThrow("organization_person_fields");
    expect(() => assertAuthorProfileIdentity(organization, editorial, portrait)).toThrow(
      "protected_identity",
    );
  });
  it("allows only canonical public raster paths, never signed/private or credentialed URLs", () => {
    const path = "/storage/v1/object/public/store-assets/library/" + "a".repeat(64) + ".webp";
    expect(safeAuthorPortrait("https://example.supabase.co" + path)).toBe(true);
    expect(safeAuthorPortrait(AUTHOR_FOUNDER_PORTRAIT)).toBe(true);
    for (const url of [
      "https://example.supabase.co" + path + "?token=private",
      "https://user:password@example.supabase.co" + path,
      "https://example.supabase.co/storage/v1/object/sign/store-assets/a.jpg",
      "javascript:alert(1)",
      "https://example.supabase.co" + path.replace(".webp", ".svg"),
    ])
      expect(safeAuthorPortrait(url)).toBe(false);
  });
  it("requires explicit publication approval, a saved revision and a version fence", () => {
    const request = {
      action: "publish",
      id: "10000000-0000-4000-8000-000000000001",
      requestId: "20000000-0000-4000-8000-000000000001",
      expectedVersion: 2,
      targetRevision: 2,
      approved: true,
      approvalNote: "Reviewed supplied profile facts.",
    };
    expect(authorProfileMutationSchema.safeParse(request).success).toBe(true);
    for (const patch of [
      { approved: false },
      { targetRevision: 0 },
      { expectedVersion: 0 },
      { approvalNote: "" },
    ]) {
      expect(authorProfileMutationSchema.safeParse({ ...request, ...patch }).success).toBe(false);
    }
  });
  it("rejects private approval and media ownership fields in a public response", () => {
    const { portraitAssetId: _privateId, ...publicDraft } = draft;
    const response = {
      ...publicDraft,
      slug: "qa-contributor",
      kind: "person",
      revision: 1,
      portraitUrl: null,
    };
    expect(publicAuthorProfileSchema.safeParse(response).success).toBe(true);
    expect(
      publicAuthorProfileSchema.safeParse({ ...response, approvalNote: "private" }).success,
    ).toBe(false);
    expect(
      publicAuthorProfileSchema.safeParse({
        ...response,
        portraitAssetId: "10000000-0000-4000-8000-000000000001",
      }).success,
    ).toBe(false);
  });
});
