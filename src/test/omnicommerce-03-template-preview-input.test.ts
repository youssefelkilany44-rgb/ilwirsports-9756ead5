import { describe, expect, it } from "vitest";
import {
  buildVisualTemplatePreviewUrl,
  parseVisualTemplatePreview,
  visualTemplateEntityPath,
  visualTemplatePreviewMessageSchema,
  matchesVisualTemplatePreview,
} from "@/lib/store/visual-template-preview";
import { defaultEntityTemplate } from "@/lib/store/visual-template";
const request = {
  templateId: "03000000-0000-4000-8000-000000000001",
  revision: 3,
  channel: "03000000-0000-4000-8000-000000000002",
};
const actorId = "03000000-0000-4000-8000-000000000003";
const entity = { kind: "product" as const, slug: "public-product" };
describe("private template preview URLs and messages", () => {
  it("maps all six eligible kinds to canonical public routes without document content", () => {
    const entries = [
      ["product", "public-product", "/product/public-product"],
      ["digital_product", "guide", "/product/guide"],
      ["collection", "training", "/collections/training"],
      ["article", "training-guide", "/blog/training-guide"],
      ["landing", "summer", "/pages/summer"],
      ["public_page", "privacy", "/privacy"],
    ] as const;
    for (const [kind, slug, path] of entries) {
      expect(visualTemplateEntityPath({ kind, slug })).toBe(path);
      const url = new URL(
        buildVisualTemplatePreviewUrl({ kind, slug }, request, "https://ilwir.test"),
      );
      expect(url.origin + url.pathname).toBe("https://ilwir.test" + path);
      expect(parseVisualTemplatePreview(url.search)).toEqual(request);
      expect([...url.searchParams.keys()]).toHaveLength(3);
    }
  });
  it("rejects incomplete, ambiguous and noncanonical preview identifiers", () => {
    const valid = new URL(buildVisualTemplatePreviewUrl(entity, request, "https://ilwir.test"))
      .searchParams;
    expect(parseVisualTemplatePreview("")).toBeNull();
    for (const key of [...valid.keys()]) {
      const missing = new URLSearchParams(valid);
      missing.delete(key);
      expect(parseVisualTemplatePreview(missing.toString())).toBeNull();
      const duplicate = new URLSearchParams(valid);
      duplicate.append(key, valid.get(key)!);
      expect(parseVisualTemplatePreview(duplicate.toString())).toBeNull();
    }
    for (const revision of ["0", "-1", "1.5", " 3", "03", "1e3", "2147483648", "Infinity"]) {
      const params = new URLSearchParams(valid);
      params.set("ilwir_template_revision", revision);
      expect(parseVisualTemplatePreview(params.toString())).toBeNull();
    }
    valid.set("ilwir_template_preview", "not-a-template");
    expect(parseVisualTemplatePreview(valid.toString())).toBeNull();
  });
  it("cannot construct preview URLs for private/configuration or off-origin routes", () => {
    for (const slug of [
      "ilwir-template-assignments",
      "ilwir-store-navigation",
      "qa-private",
      "../admin",
    ])
      expect(() =>
        buildVisualTemplatePreviewUrl({ kind: "landing", slug }, request, "https://ilwir.test"),
      ).toThrow();
    expect(() =>
      buildVisualTemplatePreviewUrl(
        { kind: "public_page", slug: "store" },
        request,
        "https://ilwir.test",
      ),
    ).toThrow();
    for (const origin of [
      "javascript:alert(1)",
      "https://ilwir.test/path",
      "https://user:secret@ilwir.test",
      "https://ilwir.test/",
    ])
      expect(() => buildVisualTemplatePreviewUrl(entity, request, origin)).toThrow();
  });
  it("strictly bounds the message and matches actor, revision, channel and entity", () => {
    const message = {
      type: "ilwir-template-preview-v1",
      event: "draft",
      ...request,
      actorId,
      entity,
      session: "03000000-0000-4000-8000-000000000004",
      sequence: 1,
      document: defaultEntityTemplate("Private"),
    };
    const parsed = visualTemplatePreviewMessageSchema.parse(message);
    expect(matchesVisualTemplatePreview(parsed, request, entity, actorId)).toBe(true);
    expect(matchesVisualTemplatePreview(parsed, { ...request, revision: 4 }, entity, actorId)).toBe(
      false,
    );
    expect(
      matchesVisualTemplatePreview(parsed, request, { ...entity, slug: "other" }, actorId),
    ).toBe(false);
    expect(matchesVisualTemplatePreview(parsed, request, entity, request.templateId)).toBe(false);
    expect(
      visualTemplatePreviewMessageSchema.safeParse({ ...message, secret: "extra" }).success,
    ).toBe(false);
    expect(visualTemplatePreviewMessageSchema.safeParse({ ...message, sequence: 0 }).success).toBe(
      false,
    );
    expect(
      visualTemplatePreviewMessageSchema.safeParse({
        ...message,
        document: { ...message.document, nodes: Array(101).fill(message.document.nodes[0]) },
      }).success,
    ).toBe(false);
  });
});
