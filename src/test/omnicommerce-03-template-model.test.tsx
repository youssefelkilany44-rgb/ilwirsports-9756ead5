import React from "react";
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { defaultDocument, newNode, visualDocumentSchema } from "@/lib/store/visual-page";
import {
  defaultEntityTemplate,
  copyVisualTemplateLayout,
  defaultTemplateAssignments,
  validateAssignableTemplate,
  validateTemplateContainer,
  assignEntityTemplate,
} from "@/lib/store/visual-template";
import {
  templateEntitySchema,
  templateAssignmentsSchema,
  TEMPLATE_ASSIGNMENTS_SLUG,
  isVisualConfigurationSlug,
} from "@/lib/store/visual-template-input";
import { publicVisualDocument } from "@/lib/store/visual-sources";
import { VisualPageRenderer } from "@/components/store/VisualPageRenderer";
const pin = {
  kind: "product" as const,
  slug: "real-product",
  entityId: "03000000-0000-4000-8000-000000000002",
  templateId: "03000000-0000-4000-8000-000000000001",
  templateRevision: 2,
};
describe("immutable template assignment model", () => {
  it("keeps old documents compatible without adding public assignment metadata", () => {
    const old = defaultDocument("Legacy");
    expect(visualDocumentSchema.parse(old).templateAssignments).toBeUndefined();
    const registry = assignEntityTemplate(defaultTemplateAssignments(), pin);
    expect(registry.templateAssignments).toEqual([pin]);
    expect(publicVisualDocument(registry).templateAssignments).toBeUndefined();
    expect(registry.templateAssignments).toEqual([pin]);
  });
  it("replaces one exact entity and preserves independent assignments", () => {
    const doc = assignEntityTemplate(assignEntityTemplate(defaultTemplateAssignments(), pin), {
      ...pin,
      kind: "article",
    });
    const result = assignEntityTemplate(doc, { ...pin, templateRevision: 5 });
    expect(result.templateAssignments).toHaveLength(2);
    expect(
      result.templateAssignments?.find((row) => row.kind === "product")?.templateRevision,
    ).toBe(5);
    expect(
      result.templateAssignments?.find((row) => row.kind === "article")?.templateRevision,
    ).toBe(2);
    expect(templateAssignmentsSchema.safeParse([pin, pin]).success).toBe(false);
  });
  it("rejects reserved, private, homepage and malformed targets", () => {
    for (const slug of [
      TEMPLATE_ASSIGNMENTS_SLUG,
      "ilwir-store-navigation",
      "qa-test",
      "/product/test",
      "Home",
    ])
      expect(templateEntitySchema.safeParse({ kind: "landing", slug }).success).toBe(false);
    for (const slug of ["home", "store", "profile", "admin", "checkout"])
      expect(templateEntitySchema.safeParse({ kind: "public_page", slug }).success).toBe(false);
    expect(templateEntitySchema.parse({ kind: "public_page", slug: "privacy" })).toEqual({
      kind: "public_page",
      slug: "privacy",
    });
    expect(isVisualConfigurationSlug(TEMPLATE_ASSIGNMENTS_SLUG)).toBe(true);
    expect(isVisualConfigurationSlug("ilwir-store-navigation")).toBe(true);
  });
  it("keeps registry payload exclusive to its reserved landing document", () => {
    const doc = defaultTemplateAssignments();
    expect(() =>
      validateTemplateContainer(TEMPLATE_ASSIGNMENTS_SLUG, "landing", doc),
    ).not.toThrow();
    expect(() => validateTemplateContainer("ordinary-page", "landing", doc)).toThrow();
    expect(() => validateTemplateContainer(TEMPLATE_ASSIGNMENTS_SLUG, "template", doc)).toThrow();
  });
  it("requires exactly one all-screen native entity slot and forbids slot children", () => {
    const doc = defaultEntityTemplate("Reusable");
    expect(validateAssignableTemplate(doc)).toEqual(doc);
    expect(() => validateAssignableTemplate(defaultDocument("Empty"))).toThrow();
    expect(() =>
      validateAssignableTemplate({
        ...doc,
        nodes: [...doc.nodes, newNode("entity_content", null)],
      }),
    ).toThrow();
    for (const visible of ["hidden", "mobile", "desktop"] as const)
      expect(() =>
        validateAssignableTemplate({ ...doc, nodes: [{ ...doc.nodes[0], visible }] }),
      ).toThrow();
    expect(() =>
      validateAssignableTemplate({
        ...doc,
        nodes: [...doc.nodes, newNode("text", doc.nodes[0].id)],
      }),
    ).toThrow();
    expect(() => validateTemplateContainer("page", "landing", doc)).toThrow();
  });
  it("preserves native controls once with no additional title at every viewport", () => {
    const doc = defaultEntityTemplate("Private template name");
    const banner = newNode("rich_text", null);
    banner.settings.heading = "Care guidance";
    doc.nodes.push(banner);
    for (const viewport of ["responsive", "mobile", "desktop"] as const) {
      const html = renderToStaticMarkup(
        <VisualPageRenderer
          document={doc}
          entityContent={
            <section>
              <h1>Real product</h1>
              <button>Choose size</button>
            </section>
          }
          showTitle={false}
          viewport={viewport}
        />,
      );
      expect(html.match(/Choose size/g)).toHaveLength(1);
      expect(html).toContain("Care guidance");
      expect(html).not.toContain("Private template name");
      expect(html.match(/<h1/g)).toHaveLength(1);
    }
  });
});
describe("template copy native content preservation", () => {
  it("keeps the mandatory source slot when copying to another template", () => {
    const source = defaultEntityTemplate("Source"),
      target = defaultEntityTemplate("Target");
    const copied = copyVisualTemplateLayout(target, source, "template");
    expect(copied.title).toBe("Target");
    expect(copied.nodes.filter((node) => node.kind === "entity_content")).toHaveLength(1);
    expect(copied.nodes[0].id).toBe(source.nodes[0].id);
    expect(() => validateAssignableTemplate(copied)).not.toThrow();
  });
  it("adds a native slot for a legacy template and strips it only for standalone pages", () => {
    const source = { ...defaultDocument("Legacy source"), nodes: [newNode("rich_text", null)] };
    const copied = copyVisualTemplateLayout(defaultEntityTemplate("Target"), source, "template");
    expect(copied.nodes.filter((node) => node.kind === "entity_content")).toHaveLength(1);
    const page = copyVisualTemplateLayout(defaultDocument("Standalone"), copied, "landing");
    expect(page.nodes.some((node) => node.kind === "entity_content")).toBe(false);
    expect(page.nodes).toHaveLength(1);
  });
});
