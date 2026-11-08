/**
 * Browser-only WebMCP actions for the currently open public product page.
 * Remote staff/admin MCP remains protected on /mcp. No orders, payment or checkout.
 */
type WebTool = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: { readOnlyHint: boolean; consequentialHint?: boolean; untrustedContentHint?: boolean };
  execute: (input: Record<string, unknown>) => unknown | Promise<unknown>;
};
type ModelContextLike = {
  registerTool: (tool: WebTool, options?: { signal: AbortSignal }) => Promise<unknown> | unknown;
};
type DocumentWithModelContext = Document & { modelContext?: ModelContextLike };
type NavigatorWithModelContext = Navigator & { modelContext?: ModelContextLike };

function openProductRoot(doc: Document): HTMLElement | null {
  const path = doc.defaultView?.location.pathname ?? "";
  if (!/^\/product\/[a-z0-9-]+\/?$/.test(path)) return null;
  const root = doc.querySelector<HTMLElement>("[data-webmcp-product-slug]");
  const slug = root?.dataset.webmcpProductSlug;
  if (!root || !slug || path.replace(/\/$/, "") !== "/product/" + slug) return null;
  return root;
}

export function readVisibleProductKits(doc: Document) {
  const root = openProductRoot(doc);
  if (!root) return { error: "Product page is not currently open or ready." };
  const kits = [...root.querySelectorAll<HTMLButtonElement>("button[data-tier]")]
    .filter((button) => button.dataset.tier && /^[a-z0-9-]{1,64}$/.test(button.dataset.tier))
    .map((button) => ({
      kit_code: button.dataset.tier!,
      selected: button.getAttribute("aria-pressed") === "true",
      visible_label: (button.innerText || button.textContent || "").replace(/\s+/g, " ").trim().slice(0, 450),
    }));
  return { product_slug: root.dataset.webmcpProductSlug, kits, source: "visible product page", read_only: true };
}

export function selectVisibleProductKit(doc: Document, input: Record<string, unknown>) {
  const root = openProductRoot(doc);
  if (!root) return { error: "Product page is not currently open or ready." };
  const code = input?.kit_code;
  if (typeof code !== "string" || !/^[a-z0-9-]{1,64}$/.test(code)) {
    return { error: "Choose an exact kit_code returned by ilwir_store_list_visible_kits." };
  }
  const button = [...root.querySelectorAll<HTMLButtonElement>("button[data-tier]")]
    .find((element) => element.dataset.tier === code);
  if (!button || button.disabled) return { error: "Kit is not available on this product page." };
  button.click();
  return {
    selected_kit_requested: code, action: "reversible_page_selection",
    checkout_started: false, payment_attempted: false,
    note: "Review size and personalization before checkout; no purchase was made.",
  };
}

export function registerProductWebMcpTools(doc: Document): () => void {
  const context = (doc as DocumentWithModelContext).modelContext ??
    (typeof navigator === "undefined" ? undefined : (navigator as NavigatorWithModelContext).modelContext);
  if (!context || !openProductRoot(doc)) return () => {};
  const controller = new AbortController();
  const tools: WebTool[] = [
    {
      name: "ilwir_store_list_visible_kits",
      description: "Read kit choices and price labels from this open ILWIR product page. No private data or changes.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      annotations: { readOnlyHint: true, untrustedContentHint: true },
      execute: () => readVisibleProductKits(doc),
    },
    {
      name: "ilwir_store_select_visible_kit",
      description: "Choose a visible kit using its page button; reversible UI only. Never cart, checkout or payment.",
      inputSchema: { type: "object", properties: {
        kit_code: { type: "string", description: "Exact kit code from ilwir_store_list_visible_kits." },
      }, required: ["kit_code"], additionalProperties: false },
      annotations: { readOnlyHint: false },
      execute: (input) => selectVisibleProductKit(doc, input),
    },
  ];
  for (const tool of tools) {
    try {
      // Gracefully degrade on browsers without WebMCP; cleanup unregisters after navigation.
      Promise.resolve(context.registerTool(tool, { signal: controller.signal })).catch(() => {});
    } catch { /* unsupported trial, permission policy or duplicate name */ }
  }
  return () => controller.abort();
}
