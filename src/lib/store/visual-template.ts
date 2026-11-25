import {
  defaultDocument,
  newNode,
  validatePublishablePage,
  visualDocumentSchema,
  type VisualDocument,
} from "./visual-page";
import { TEMPLATE_ASSIGNMENTS_SLUG, type TemplateAssignment } from "./visual-template-input";
export {
  TEMPLATE_ASSIGNMENTS_SLUG,
  isVisualConfigurationSlug,
  templateEntityKinds,
  publicTemplatePages,
} from "./visual-template-input";
export type { TemplateEntity, TemplateAssignment } from "./visual-template-input";

export function defaultEntityTemplate(title: string): VisualDocument {
  return { ...defaultDocument(title), nodes: [newNode("entity_content", null)] };
}
export function defaultTemplateAssignments(): VisualDocument {
  const marker = newNode("rich_text", null);
  marker.settings.heading = "Template assignments";
  return { ...defaultDocument("Template assignments"), templateAssignments: [], nodes: [marker] };
}
export function validateAssignableTemplate(document: VisualDocument): VisualDocument {
  const doc = validatePublishablePage(document);
  const slots = doc.nodes.filter((node) => node.kind === "entity_content");
  if (
    doc.templateAssignments !== undefined ||
    slots.length !== 1 ||
    slots[0].parentId !== null ||
    slots[0].visible !== "all" ||
    doc.nodes.some((node) => node.parentId === slots[0]?.id)
  )
    throw new Error(
      "A reusable entity template needs exactly one visible, empty entity content section on all screens.",
    );
  return doc;
}
export function validateTemplateContainer(slug: string, kind: string, document: VisualDocument) {
  if (slug === TEMPLATE_ASSIGNMENTS_SLUG) {
    if (
      kind !== "landing" ||
      document.templateAssignments === undefined ||
      document.nodes.some((n) => n.kind === "entity_content")
    )
      throw new Error("Template assignments use their reserved landing document.");
  } else if (document.templateAssignments !== undefined) {
    throw new Error("Template assignments belong only to the reserved assignment document.");
  } else if (kind !== "template" && document.nodes.some((n) => n.kind === "entity_content")) {
    throw new Error("Entity content sections belong only to reusable templates.");
  }
}
export function assignEntityTemplate(
  document: VisualDocument,
  assignment: TemplateAssignment,
): VisualDocument {
  const rows = document.templateAssignments ?? [];
  return {
    ...document,
    templateAssignments: [
      ...rows.filter((row) => row.kind !== assignment.kind || row.slug !== assignment.slug),
      assignment,
    ],
  };
}
/** Reusing a template must preserve its native entity section on template targets. */
export function copyVisualTemplateLayout(
  target: VisualDocument,
  source: VisualDocument,
  targetKind: string,
): VisualDocument {
  let nodes = source.nodes.filter(
    (node) => targetKind === "template" || node.kind !== "entity_content",
  );
  if (targetKind === "template" && !nodes.some((node) => node.kind === "entity_content"))
    nodes = [...nodes, newNode("entity_content", null)];
  const copied = visualDocumentSchema.parse({ ...target, nodes, settings: source.settings });
  return targetKind === "template" ? validateAssignableTemplate(copied) : copied;
}
