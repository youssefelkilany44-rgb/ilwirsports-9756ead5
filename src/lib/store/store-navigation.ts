import { isVisualConfigurationSlug } from "./visual-template-input";
import {
  childrenOf,
  defaultDocument,
  newNode,
  visualDocumentSchema,
  pageHref,
  type VisualDocument,
  type VisualNode,
} from "./visual-page";
export const STORE_NAVIGATION_SLUG = "ilwir-store-navigation";
export type NavVisibility = "all" | "mobile" | "desktop";
export type NavLink = { id: string; label: string; href: string; visible: NavVisibility };
export type NavGroup = { id: string; label: string; visible: NavVisibility; links: NavLink[] };
export type StoreNavigation = { header: (NavLink | NavGroup)[]; footer: (NavLink | NavGroup)[] };
export type ReleasedStoreNavigation = { revision: number | null; navigation: StoreNavigation };
export type StoreNavigationSnapshot = ReleasedStoreNavigation & { checkedAt: number };
export const emptyNavigation = (): StoreNavigation => ({ header: [], footer: [] });
const safeStatic = new Set(["/store", "/blog", "/privacy", "/terms"]);
export function navigationTarget(href: string) {
  if (!pageHref.safeParse(href).success) return null;
  if (safeStatic.has(href)) return { kind: "static" as const, slug: href };
  const m = href.match(/^\/(product|collections|pages|blog)\/([a-z0-9]+(?:-[a-z0-9]+)*)$/);
  if (!m || /^qa(-|$)/.test(m[2]) || (m[1] === "pages" && isVisualConfigurationSlug(m[2])))
    return null;
  return { kind: m[1] as "product" | "collections" | "pages" | "blog", slug: m[2] };
}
function intersect(a: VisualNode["visible"], b: VisualNode["visible"]): NavVisibility | null {
  if (a === "hidden" || b === "hidden") return null;
  if (a === "all") return b;
  if (b === "all") return a;
  return a === b ? a : null;
}
/** Only this explicit document can supply global navigation. All drafts and
 * ordinary page navigation sections remain independent of the store shell. */
export function projectStoreNavigation(raw: unknown): StoreNavigation {
  const doc = visualDocumentSchema.parse(raw);
  const roots = childrenOf(doc, null),
    result = emptyNavigation();
  if (
    !roots.length ||
    roots.length > 2 ||
    roots.some((n) => n.kind !== "navigation" || n.settings.navigationPlacement === "body")
  )
    throw new Error("Store navigation needs one header and/or footer navigation section.");
  const placements = new Set<string>();
  let count = 0;
  for (const root of roots) {
    const placement = root.settings.navigationPlacement;
    if (placement === "body" || placements.has(placement))
      throw new Error("Use each navigation placement only once.");
    placements.add(placement);
    const link = (n: VisualNode, parentVisibility: VisualNode["visible"]): NavLink | null => {
      if (
        n.kind !== "button" ||
        childrenOf(doc, n.id).length ||
        !n.settings.label.trim() ||
        !navigationTarget(n.settings.href)
      )
        throw new Error("Navigation links must have a label and an eligible public destination.");
      if (++count > 24) throw new Error("At most 24 navigation links.");
      const visible = intersect(parentVisibility, n.visible);
      return visible
        ? { id: n.id, label: n.settings.label.trim(), href: n.settings.href, visible }
        : null;
    };
    for (const n of childrenOf(doc, root.id)) {
      if (n.kind === "button") {
        const item = link(n, root.visible);
        if (item) result[placement].push(item);
        continue;
      }
      if (n.kind !== "group" || !n.settings.heading.trim())
        throw new Error("Use labelled groups containing links.");
      const visible = intersect(root.visible, n.visible);
      const links = childrenOf(doc, n.id).flatMap((c) => {
        const item = link(c, visible ?? "hidden");
        return item ? [item] : [];
      });
      if (visible && links.length)
        result[placement].push({ id: n.id, label: n.settings.heading.trim(), visible, links });
    }
  }
  return result;
}
/** A group only exists on viewports where at least one eligible child exists. */
export function navigationEntryVisibility(entry: NavLink | NavGroup): NavVisibility | null {
  if (!("links" in entry)) return entry.visible;
  const viewports = new Set(
    entry.links.flatMap((link) => {
      const visible = intersect(entry.visible, link.visible);
      return visible === "all" ? ["mobile", "desktop"] : visible ? [visible] : [];
    }),
  );
  return viewports.size === 2
    ? "all"
    : viewports.has("mobile")
      ? "mobile"
      : viewports.has("desktop")
        ? "desktop"
        : null;
}
export function navigationLinks(nav: StoreNavigation) {
  return [...nav.header, ...nav.footer].flatMap((n) => ("links" in n ? n.links : [n]));
}
export function filterStoreNavigation(
  nav: StoreNavigation,
  eligible: ReadonlySet<string>,
): StoreNavigation {
  const filter = (entries: (NavLink | NavGroup)[]) =>
    entries.flatMap((n): (NavLink | NavGroup)[] => {
      if ("links" in n) {
        const links = n.links.filter((l) => eligible.has(l.href));
        const visible = navigationEntryVisibility({ ...n, links });
        return visible ? [{ ...n, visible, links }] : [];
      }
      return eligible.has(n.href) ? [n] : [];
    });
  return { header: filter(nav.header), footer: filter(nav.footer) };
}
export function defaultStoreNavigation(): VisualDocument {
  const header = newNode("navigation", null),
    footer = newNode("navigation", null);
  header.settings.navigationPlacement = "header";
  footer.settings.navigationPlacement = "footer";
  header.settings.heading = "Store menu";
  footer.settings.heading = "Store information";
  const button = (parent: string, label: string, href: string) => {
    const n = newNode("button", parent);
    n.settings.label = label;
    n.settings.href = href;
    return n;
  };
  return visualDocumentSchema.parse({
    ...defaultDocument("Store navigation"),
    nodes: [
      header,
      button(header.id, "Shop", "/store"),
      button(header.id, "Articles", "/blog"),
      footer,
      button(footer.id, "Privacy", "/privacy"),
      button(footer.id, "Terms", "/terms"),
    ],
  });
}
