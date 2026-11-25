/**
 * Browser-only WebMCP actions for the currently open public product page.
 * Remote staff/admin MCP remains protected on /mcp. No orders, payment or checkout.
 */
import {
  ListVisibleKitsInput,
  SelectVisibleKitInput,
  WEBMCP_KIT_CODE_PATTERN,
  WEBMCP_KIT_LIMIT,
  WEBMCP_LABEL_LIMIT,
  WEBMCP_LABEL_NODE_LIMIT,
  WEBMCP_SLUG_LIMIT,
  listVisibleKitsInputSchema,
  listVisibleKitsOutputSchema,
  selectVisibleKitInputSchema,
  selectVisibleKitOutputSchema,
  unverifiedKitSelection,
  webMcpFailure,
  type ListVisibleKitsResult,
  type SelectVisibleKitResult,
  type VisibleKitView,
  type WebMcpBeforeActionFailure,
} from "./store-product-contracts";

export type ProductWebMcpTool = {
  name: "ilwir_store_list_visible_kits" | "ilwir_store_select_visible_kit";
  description: string;
  inputSchema: Record<string, unknown>;
  outputSchema: Record<string, unknown>;
  annotations: {
    readOnlyHint: boolean;
    consequentialHint?: boolean;
    untrustedContentHint?: boolean;
  };
  execute: (
    input: unknown,
    options?: { signal: AbortSignal },
  ) => ListVisibleKitsResult | SelectVisibleKitResult;
};
type ModelContextLike = {
  registerTool: (
    tool: ProductWebMcpTool,
    options?: { signal: AbortSignal },
  ) => Promise<unknown> | unknown;
};
type DocumentWithModelContext = Document & { modelContext?: ModelContextLike };
type NavigatorWithModelContext = Navigator & { modelContext?: ModelContextLike };

function openProductRoot(doc: Document): HTMLElement | null {
  const path = doc.defaultView?.location.pathname ?? "";
  if (!/^\/product\/[a-z0-9-]+\/?$/.test(path)) return null;
  const roots = doc.querySelectorAll<HTMLElement>("[data-webmcp-product-slug]");
  if (roots.length !== 1) return null;
  const root = roots[0];
  const slug = root.dataset.webmcpProductSlug;
  if (
    !root.isConnected ||
    !slug ||
    slug.length > WEBMCP_SLUG_LIMIT ||
    path.replace(/\/$/, "") !== "/product/" + slug
  )
    return null;
  return root;
}

/** Conservative DOM visibility, without claiming viewport hit-testing or stock availability. */
function visibleAncestors(element: HTMLElement, doc: Document, interaction: boolean): boolean {
  const view = doc.defaultView;
  if (!view || !element.isConnected || element.ownerDocument !== doc) return false;
  for (let current: HTMLElement | null = element; current; current = current.parentElement) {
    const ariaHidden = current.getAttribute("aria-hidden");
    const ariaDisabled = current.getAttribute("aria-disabled");
    if (
      current.hidden ||
      current.hasAttribute("inert") ||
      (ariaHidden !== null && ariaHidden !== "false")
    )
      return false;
    if (interaction && ariaDisabled !== null && ariaDisabled !== "false") return false;
    const style = view.getComputedStyle(current);
    if (
      style.display === "none" ||
      style.visibility === "hidden" ||
      style.visibility === "collapse" ||
      style.getPropertyValue("content-visibility") === "hidden" ||
      (style.opacity !== "" && Number(style.opacity) === 0)
    )
      return false;
    if (interaction && style.pointerEvents === "none") return false;
    if (current.tagName === "DETAILS" && !current.hasAttribute("open")) {
      const summary = [...current.children].find((child) => child.tagName === "SUMMARY");
      if (!summary?.contains(element)) return false;
    }
  }
  return true;
}

function hasRenderedBox(element: HTMLElement): boolean {
  return [...element.getClientRects()].some(
    (rect) =>
      Number.isFinite(rect.width) &&
      Number.isFinite(rect.height) &&
      rect.width > 0 &&
      rect.height > 0,
  );
}

function disabledByFieldset(button: HTMLButtonElement): boolean {
  for (let parent = button.parentElement; parent; parent = parent.parentElement) {
    if (parent.tagName !== "FIELDSET" || !parent.hasAttribute("disabled")) continue;
    const legend = [...parent.children].find((child) => child.tagName === "LEGEND");
    if (!legend?.contains(button)) return true;
  }
  return false;
}

function availableButton(button: HTMLButtonElement, doc: Document): boolean {
  return (
    !button.disabled &&
    !disabledByFieldset(button) &&
    // A tier selector must not become an implicit submit/reset action after markup changes.
    (!button.form || button.type === "button") &&
    visibleAncestors(button, doc, true) &&
    hasRenderedBox(button)
  );
}

/** Preorder traversal with constant auxiliary space, stopping before the root's siblings. */
function nextLabelNode(node: Node, root: Node): Node | null {
  if (node.firstChild) return node.firstChild;
  for (let current: Node | null = node; current && current !== root; current = current.parentNode) {
    if (current.nextSibling) return current.nextSibling;
  }
  return null;
}

function visibleLabel(
  button: HTMLButtonElement,
  doc: Document,
): { text: string; truncated: boolean } | null {
  const parts: string[] = [];
  let visited = 0;
  // Count all descendant text nodes, including hidden text, before filtering output.
  // This bound is on text nodes, not on the number of element/comment nodes visited.
  for (let node: Node | null = button.firstChild; node; node = nextLabelNode(node, button)) {
    if (node.nodeType !== 3 /* Node.TEXT_NODE */) continue;
    if (++visited > WEBMCP_LABEL_NODE_LIMIT) return null;
    const parent = node.parentElement;
    if (
      !parent ||
      parent.closest("script,style,noscript,template") ||
      !visibleAncestors(parent, doc, false)
    )
      continue;
    parts.push(node.textContent ?? "");
  }
  const text = parts.join(" ").replace(/\s+/g, " ").trim();
  // Do not leave a lone high surrogate when the display excerpt ends mid-codepoint.
  const excerpt = text.slice(0, WEBMCP_LABEL_LIMIT).replace(/[\uD800-\uDBFF]$/, "");
  return { text: excerpt, truncated: excerpt.length < text.length };
}

type PageKits =
  | {
      ok: true;
      product_slug: string;
      kits: Array<{ button: HTMLButtonElement; view: VisibleKitView }>;
    }
  | WebMcpBeforeActionFailure;

function readPageKits(doc: Document): PageKits {
  const root = openProductRoot(doc);
  if (!root || !visibleAncestors(root, doc, true) || !hasRenderedBox(root))
    return webMcpFailure("page_unavailable");
  const candidates = root.querySelectorAll<HTMLButtonElement>("button[data-tier]");
  if (candidates.length > WEBMCP_KIT_LIMIT) return webMcpFailure("page_too_large");
  const kits: Array<{ button: HTMLButtonElement; view: VisibleKitView }> = [];
  const codes = new Set<string>();
  for (const button of candidates) {
    if (!availableButton(button, doc)) continue;
    const code = button.dataset.tier;
    const pressed = button.getAttribute("aria-pressed");
    if (
      !code ||
      !new RegExp(WEBMCP_KIT_CODE_PATTERN).test(code) ||
      (pressed !== "true" && pressed !== "false")
    ) {
      return webMcpFailure("page_unavailable");
    }
    if (codes.has(code)) return webMcpFailure("ambiguous_page");
    const label = visibleLabel(button, doc);
    if (!label) return webMcpFailure("page_too_large");
    codes.add(code);
    kits.push({
      button,
      view: {
        kit_code: code,
        selected: pressed === "true",
        visible_label: label.text,
        label_truncated: label.truncated,
      },
    });
  }
  return { ok: true, product_slug: root.dataset.webmcpProductSlug!, kits };
}

export function readVisibleProductKits(doc: Document): ListVisibleKitsResult {
  try {
    const page = readPageKits(doc);
    if (!page.ok) return page;
    return {
      ok: true,
      product_slug: page.product_slug,
      kits: page.kits.map((kit) => kit.view),
      returned: page.kits.length,
      candidate_limit: WEBMCP_KIT_LIMIT,
      source: "visible product page",
      read_scope: "visible_interactable_kit_buttons",
      read_only: true,
    };
  } catch {
    return webMcpFailure("page_unavailable");
  }
}

export function selectVisibleProductKit(doc: Document, input: unknown): SelectVisibleKitResult {
  const parsed = SelectVisibleKitInput.safeParse(input);
  if (!parsed.success) return webMcpFailure("invalid_input");
  let page: PageKits;
  try {
    page = readPageKits(doc);
  } catch {
    return webMcpFailure("page_unavailable");
  }
  if (!page.ok) return page;
  const kit = page.kits.find((item) => item.view.kit_code === parsed.data.kit_code);
  if (!kit) return webMcpFailure("kit_unavailable");
  try {
    // Reuse the PDP's existing onClick/setVariantId; never recreate variant or price selection here.
    kit.button.click();
    return {
      ok: true,
      product_slug: page.product_slug,
      selected_kit_requested: parsed.data.kit_code,
      action: "reversible_page_selection",
      selection_status: "requested",
      checkout_started: false,
      payment_attempted: false,
      note: "Review size and personalization before checkout; no purchase was made.",
    };
  } catch {
    return unverifiedKitSelection();
  }
}

export function registerProductWebMcpTools(doc: Document): () => void {
  const context =
    (doc as DocumentWithModelContext).modelContext ??
    (typeof navigator === "undefined"
      ? undefined
      : (navigator as NavigatorWithModelContext).modelContext);
  if (!context || !openProductRoot(doc)) return () => {};
  const controller = new AbortController();
  const tools: ProductWebMcpTool[] = [
    {
      name: "ilwir_store_list_visible_kits",
      description:
        "Read visible, enabled kit buttons and their page labels. At most 50 candidate buttons; never an inventory or checkout quote.",
      inputSchema: listVisibleKitsInputSchema,
      outputSchema: listVisibleKitsOutputSchema,
      annotations: { readOnlyHint: true, untrustedContentHint: true },
      execute: (input, options) => {
        if (!ListVisibleKitsInput.safeParse(input).success) return webMcpFailure("invalid_input");
        if (controller.signal.aborted || options?.signal?.aborted === true)
          return webMcpFailure("execution_cancelled");
        return readVisibleProductKits(doc);
      },
    },
    {
      name: "ilwir_store_select_visible_kit",
      description:
        "Request a visible, enabled kit using its existing page button; reversible UI only. Never cart, checkout or payment.",
      inputSchema: selectVisibleKitInputSchema,
      outputSchema: selectVisibleKitOutputSchema,
      annotations: { readOnlyHint: false },
      execute: (input, options) => {
        if (controller.signal.aborted || options?.signal?.aborted === true)
          return webMcpFailure("execution_cancelled");
        return selectVisibleProductKit(doc, input);
      },
    },
  ];
  for (const tool of tools) {
    try {
      // Gracefully degrade on browsers without WebMCP; cleanup unregisters after navigation.
      Promise.resolve(context.registerTool(tool, { signal: controller.signal })).catch(() => {});
    } catch {
      /* unsupported trial, permission policy or duplicate name */
    }
  }
  return () => controller.abort();
}
