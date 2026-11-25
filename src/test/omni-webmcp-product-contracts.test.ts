// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Ajv from "ajv";
import {
  ListVisibleKitsInput,
  ListVisibleKitsOutput,
  SelectVisibleKitInput,
  SelectVisibleKitOutput,
  WEBMCP_KIT_LIMIT,
  WEBMCP_LABEL_LIMIT,
  WEBMCP_LABEL_NODE_LIMIT,
  listVisibleKitsInputSchema,
  listVisibleKitsOutputSchema,
  selectVisibleKitInputSchema,
  selectVisibleKitOutputSchema,
} from "@/lib/webmcp/store-product-contracts";
import {
  registerProductWebMcpTools,
  readVisibleProductKits,
  selectVisibleProductKit,
  type ProductWebMcpTool,
} from "@/lib/webmcp/store-product-tools";

const ajv = new Ajv({ strict: true, allErrors: true });
const validListInput = ajv.compile(listVisibleKitsInputSchema);
const validSelectInput = ajv.compile(selectVisibleKitInputSchema);
const validListOutput = ajv.compile(listVisibleKitsOutputSchema);
const validSelectOutput = ajv.compile(selectVisibleKitOutputSchema);
const slug = "ilwir-obsidian-energy";
const normalButtons = [
  '<button type="button" data-tier="signal-jersey" aria-pressed="true">Signal Jersey MYR 75.05</button>',
  '<button type="button" data-tier="match-kit" aria-pressed="false">Match Kit MYR 113.05</button>',
].join("");

function rectangles(visible = true): DOMRectList {
  const values = visible ? [new DOMRect(0, 0, 180, 40)] : [];
  return Object.assign(values, { item: (index: number) => values[index] ?? null });
}
function page(buttons = normalButtons) {
  window.history.replaceState(null, "", "/product/" + slug);
  document.body.innerHTML = `<main data-webmcp-product-slug="${slug}">${buttons}</main>`;
}
function kitButton(code = "match-kit") {
  const button = document.querySelector<HTMLButtonElement>(`button[data-tier="${code}"]`);
  if (!button) throw new Error("Required fixture button is absent");
  return button;
}
function registeredTools() {
  const tools: ProductWebMcpTool[] = [];
  const signals: AbortSignal[] = [];
  Object.defineProperty(document, "modelContext", {
    configurable: true,
    value: {
      registerTool: (tool: ProductWebMcpTool, options?: { signal: AbortSignal }) => {
        tools.push(tool);
        if (options) signals.push(options.signal);
        return Promise.resolve();
      },
    },
  });
  const cleanup = registerProductWebMcpTools(document);
  const list = tools.find((tool) => tool.name === "ilwir_store_list_visible_kits");
  const select = tools.find((tool) => tool.name === "ilwir_store_select_visible_kit");
  if (!list || !select) throw new Error("The real WebMCP callbacks did not register");
  return { tools, list, select, cleanup, signals };
}
function expectListContract(value: unknown) {
  expect(validListOutput(value), JSON.stringify(validListOutput.errors)).toBe(true);
  expect(ListVisibleKitsOutput.safeParse(value).success).toBe(true);
}
function expectSelectContract(value: unknown) {
  expect(validSelectOutput(value), JSON.stringify(validSelectOutput.errors)).toBe(true);
  expect(SelectVisibleKitOutput.safeParse(value).success).toBe(true);
}

beforeEach(() => {
  page();
  // happy-dom has no layout engine. Model only this browser geometry boundary;
  // production visibility rules, DOM traversal and registered callbacks remain real.
  vi.spyOn(Element.prototype, "getClientRects").mockImplementation(() => rectangles());
});
afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
  delete (document as Document & { modelContext?: unknown }).modelContext;
  delete (navigator as Navigator & { modelContext?: unknown }).modelContext;
});

describe("actual WebMCP callback input and output contracts", () => {
  it("publishes both concrete schemas with unchanged public tool names and read hints", () => {
    const { tools, list, select } = registeredTools();
    expect(tools.map((tool) => tool.name)).toEqual([
      "ilwir_store_list_visible_kits",
      "ilwir_store_select_visible_kit",
    ]);
    expect(list.inputSchema).toEqual(listVisibleKitsInputSchema);
    expect(list.outputSchema).toEqual(listVisibleKitsOutputSchema);
    expect(list.annotations).toEqual({ readOnlyHint: true, untrustedContentHint: true });
    expect(select.inputSchema).toEqual(selectVisibleKitInputSchema);
    expect(select.outputSchema).toEqual(selectVisibleKitOutputSchema);
    expect(select.annotations.readOnlyHint).toBe(false);
    const result = list.execute({});
    expectListContract(result);
    expect(result).toMatchObject({
      ok: true,
      product_slug: slug,
      returned: 2,
      candidate_limit: 50,
      read_only: true,
      read_scope: "visible_interactable_kit_buttons",
      kits: [
        {
          kit_code: "signal-jersey",
          selected: true,
          visible_label: "Signal Jersey MYR 75.05",
          label_truncated: false,
        },
        {
          kit_code: "match-kit",
          selected: false,
          visible_label: "Match Kit MYR 113.05",
          label_truncated: false,
        },
      ],
    });
  });

  it.each([null, undefined, [], "", 0, false, { limit: 1 }, { kit_code: "match-kit" }])(
    "rejects an invalid zero-argument callback input before reading the page: %j",
    (input) => {
      const { list } = registeredTools();
      const read = vi.spyOn(document, "querySelectorAll");
      const result = list.execute(input);
      expect(result).toMatchObject({
        ok: false,
        error: { code: "invalid_input", outcome: "not_applied" },
      });
      expectListContract(result);
      expect(read).not.toHaveBeenCalled();
      expect(validListInput(input)).toBe(false);
      expect(ListVisibleKitsInput.safeParse(input).success).toBe(false);
    },
  );

  it.each([
    null,
    undefined,
    [],
    "match-kit",
    {},
    { kit_code: 1 },
    { kit_code: "" },
    { kit_code: "MATCH" },
    { kit_code: "javascript:evil" },
    { kit_code: "a".repeat(65) },
    { kit_code: "match-kit\n" },
    { kit_code: "match-kit\r\n" },
    { kit_code: "match-kit", checkout: true },
    { kit_code: "match-kit", user_id: "another-user" },
  ])("rejects an invalid selection callback input without a click: %j", (input) => {
    const { select } = registeredTools();
    const click = vi.fn();
    kitButton().addEventListener("click", click);
    const read = vi.spyOn(document, "querySelectorAll");
    const result = select.execute(input);
    expect(result).toMatchObject({
      ok: false,
      error: { code: "invalid_input", outcome: "not_applied" },
    });
    expectSelectContract(result);
    expect(click).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
    expect(validSelectInput(input)).toBe(false);
    expect(SelectVisibleKitInput.safeParse(input).success).toBe(false);
  });

  it("requests the existing native page-button action once without claiming its resulting selection", () => {
    const { select, list } = registeredTools();
    const first = kitButton("signal-jersey");
    const button = kitButton();
    const listener = vi.fn(() => {
      first.setAttribute("aria-pressed", "false");
      button.setAttribute("aria-pressed", "true");
    });
    button.addEventListener("click", listener);
    const result = select.execute({ kit_code: "match-kit" });
    expect(validSelectInput({ kit_code: "match-kit" })).toBe(true);
    expectSelectContract(result);
    expect(result).toMatchObject({
      ok: true,
      product_slug: slug,
      selected_kit_requested: "match-kit",
      selection_status: "requested",
      action: "reversible_page_selection",
      checkout_started: false,
      payment_attempted: false,
    });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(first.getAttribute("aria-pressed")).toBe("false");
    expectListContract(list.execute({}));
  });

  it("keeps the receipt at requested even when the page handler leaves selection unchanged", () => {
    const { select } = registeredTools();
    const result = select.execute({ kit_code: "match-kit" });
    expectSelectContract(result);
    expect(result).toMatchObject({ ok: true, selection_status: "requested" });
    expect(kitButton().getAttribute("aria-pressed")).toBe("false");
  });

  it("rejects extra output data and invalid action claims in the published schemas", () => {
    const { list, select } = registeredTools();
    const listed = list.execute({});
    const selected = select.execute({ kit_code: "match-kit" });
    expect(validListOutput({ ...listed, internal_user_id: "private" })).toBe(false);
    expect(validSelectOutput({ ...selected, checkout_started: true })).toBe(false);
    expect(validSelectOutput({ ...selected, selection_status: "confirmed" })).toBe(false);
    expect(
      validSelectOutput({
        ok: false,
        error: {
          code: "selection_unverified",
          message: "Inspect the page.",
          outcome: "not_applied",
        },
      }),
    ).toBe(false);
  });
});

describe("bounded visible and interactable DOM evidence", () => {
  it.each([
    ["button hidden", '<button hidden data-tier="match-kit" aria-pressed="false">Private</button>'],
    [
      "ancestor hidden",
      '<section hidden><button data-tier="match-kit" aria-pressed="false">Private</button></section>',
    ],
    [
      "ancestor inert",
      '<section inert><button data-tier="match-kit" aria-pressed="false">Private</button></section>',
    ],
    [
      "ancestor aria-hidden",
      '<section aria-hidden="true"><button data-tier="match-kit" aria-pressed="false">Private</button></section>',
    ],
    [
      "ancestor aria-disabled",
      '<section aria-disabled="true"><button data-tier="match-kit" aria-pressed="false">Private</button></section>',
    ],
    [
      "malformed aria-hidden",
      '<section aria-hidden="unknown"><button data-tier="match-kit" aria-pressed="false">Private</button></section>',
    ],
    [
      "malformed aria-disabled",
      '<section aria-disabled="unknown"><button data-tier="match-kit" aria-pressed="false">Private</button></section>',
    ],
    [
      "native disabled",
      '<button disabled data-tier="match-kit" aria-pressed="false">Private</button>',
    ],
    [
      "fieldset disabled",
      '<fieldset disabled><button data-tier="match-kit" aria-pressed="false">Private</button></fieldset>',
    ],
    [
      "CSS display",
      '<section style="display:none"><button data-tier="match-kit" aria-pressed="false">Private</button></section>',
    ],
    [
      "CSS visibility",
      '<section style="visibility:hidden"><button data-tier="match-kit" aria-pressed="false">Private</button></section>',
    ],
    [
      "CSS opacity",
      '<section style="opacity:0"><button data-tier="match-kit" aria-pressed="false">Private</button></section>',
    ],
    [
      "CSS pointer events",
      '<section style="pointer-events:none"><button data-tier="match-kit" aria-pressed="false">Private</button></section>',
    ],
    [
      "closed details",
      '<details><summary>Kits</summary><button data-tier="match-kit" aria-pressed="false">Private</button></details>',
    ],
    [
      "implicit form submit",
      '<form><button data-tier="match-kit" aria-pressed="false">Private</button></form>',
    ],
  ])("omits and refuses %s controls", (_label, markup) => {
    page(markup);
    const { list, select } = registeredTools();
    const click = vi.fn();
    kitButton().addEventListener("click", click);
    const listed = list.execute({});
    expectListContract(listed);
    expect(listed).toMatchObject({ ok: true, kits: [], returned: 0 });
    const selected = select.execute({ kit_code: "match-kit" });
    expectSelectContract(selected);
    expect(selected).toMatchObject({
      ok: false,
      error: { code: "kit_unavailable", outcome: "not_applied" },
    });
    expect(click).not.toHaveBeenCalled();
    expect(JSON.stringify(listed)).not.toContain("Private");
  });

  it("preserves the disabled-fieldset first-legend exception for an otherwise enabled button", () => {
    page(
      '<fieldset disabled><legend><button type="button" data-tier="match-kit" aria-pressed="false">Visible</button></legend></fieldset>',
    );
    const { list, select } = registeredTools();
    const click = vi.fn();
    kitButton().addEventListener("click", click);
    expect(list.execute({})).toMatchObject({ ok: true, returned: 1 });
    const result = select.execute({ kit_code: "match-kit" });
    expectSelectContract(result);
    expect(result).toMatchObject({ ok: true, selection_status: "requested" });
    expect(click).toHaveBeenCalledTimes(1);
  });

  it("does not let an inner legend bypass a disabled outer fieldset", () => {
    page(
      '<fieldset disabled><fieldset><legend><button data-tier="match-kit" aria-pressed="false">Unavailable</button></legend></fieldset></fieldset>',
    );
    expect(readVisibleProductKits(document)).toMatchObject({ ok: true, returned: 0 });
    expect(selectVisibleProductKit(document, { kit_code: "match-kit" })).toMatchObject({
      ok: false,
      error: { code: "kit_unavailable" },
    });
  });

  it("does not mistake a zero-area box for an available button", () => {
    const button = kitButton();
    vi.spyOn(button, "getClientRects").mockReturnValue(rectangles(false));
    const { list, select } = registeredTools();
    expect(list.execute({})).toMatchObject({ ok: true, returned: 1 });
    expect(select.execute({ kit_code: "match-kit" })).toMatchObject({
      error: { code: "kit_unavailable" },
    });
  });

  it("visits nested and trailing text in order without leaving the selected button root", () => {
    page(
      '<button data-tier="match-kit" aria-pressed="false">Before <span>Inner <strong>Deep</strong> After</span> End<!--NOT-LABEL--></button><button data-tier="other-kit" aria-pressed="false">OTHER-BUTTON</button>',
    );
    document.body.insertAdjacentHTML("beforeend", "<aside>OUTSIDE-PRODUCT</aside>");
    const { list } = registeredTools();
    const result = list.execute({});
    expectListContract(result);
    expect(result).toMatchObject({
      ok: true,
      returned: 2,
      kits: [
        {
          kit_code: "match-kit",
          visible_label: "Before Inner Deep After End",
          label_truncated: false,
        },
        { kit_code: "other-kit", visible_label: "OTHER-BUTTON", label_truncated: false },
      ],
    });
    expect(JSON.stringify(result)).not.toMatch(/NOT-LABEL|OUTSIDE-PRODUCT/);
  });

  it("accepts exactly 256 text nodes even though their wrapping elements exceed that count", () => {
    page(
      '<button data-tier="match-kit" aria-pressed="false">' +
        "<span><strong>x</strong></span>".repeat(WEBMCP_LABEL_NODE_LIMIT) +
        "</button>",
    );
    const { list } = registeredTools();
    const result = list.execute({});
    expectListContract(result);
    expect(result).toMatchObject({
      ok: true,
      returned: 1,
      kits: [
        {
          kit_code: "match-kit",
          visible_label: Array.from({ length: WEBMCP_LABEL_NODE_LIMIT }, () => "x")
            .join(" ")
            .slice(0, WEBMCP_LABEL_LIMIT),
          label_truncated: true,
        },
      ],
    });
  });

  it("counts hidden descendant text toward the traversal bound without revealing it or clicking", () => {
    page(
      '<button data-tier="match-kit" aria-pressed="false">Visible' +
        "<span hidden>SECRET-HIDDEN</span>".repeat(WEBMCP_LABEL_NODE_LIMIT) +
        "</button>",
    );
    const { list, select } = registeredTools();
    const click = vi.fn();
    kitButton().addEventListener("click", click);
    const listed = list.execute({});
    const selected = select.execute({ kit_code: "match-kit" });
    expectListContract(listed);
    expectSelectContract(selected);
    expect(listed).toMatchObject({
      ok: false,
      error: { code: "page_too_large", outcome: "not_applied" },
    });
    expect(selected).toMatchObject({
      ok: false,
      error: { code: "page_too_large", outcome: "not_applied" },
    });
    expect(listed).not.toHaveProperty("kits");
    expect(JSON.stringify([listed, selected])).not.toContain("SECRET-HIDDEN");
    expect(click).not.toHaveBeenCalled();
  });

  it("reads only public label text and explicitly marks a bounded display excerpt", () => {
    page(
      '<button data-tier="match-kit" aria-pressed="false">Match <span hidden>SECRET-HIDDEN</span><span> Kit </span><span style="display:none">SECRET-CSS</span></button>',
    );
    document.body.insertAdjacentHTML("beforeend", "<aside>PRIVATE-OUTSIDE-PRODUCT</aside>");
    const { list } = registeredTools();
    const result = list.execute({});
    expectListContract(result);
    expect(result).toMatchObject({
      kits: [{ visible_label: "Match Kit", label_truncated: false }],
    });
    expect(JSON.stringify(result)).not.toMatch(/SECRET|PRIVATE/);
    kitButton().textContent = "x".repeat(WEBMCP_LABEL_LIMIT + 1);
    const bounded = list.execute({});
    expectListContract(bounded);
    expect(bounded).toMatchObject({
      kits: [{ visible_label: "x".repeat(WEBMCP_LABEL_LIMIT), label_truncated: true }],
    });
  });

  it("refuses an oversized label traversal without fabricating an empty or partial list", () => {
    page(
      '<button data-tier="match-kit" aria-pressed="false">' +
        "<span>x</span>".repeat(WEBMCP_LABEL_NODE_LIMIT + 1) +
        "</button>",
    );
    const { list, select } = registeredTools();
    const result = list.execute({});
    expectListContract(result);
    expect(result).toMatchObject({ ok: false, error: { code: "page_too_large" } });
    expect(result).not.toHaveProperty("kits");
    const click = vi.fn();
    kitButton().addEventListener("click", click);
    expectSelectContract(select.execute({ kit_code: "match-kit" }));
    expect(click).not.toHaveBeenCalled();
  });

  it("returns all 50 candidates, then fails closed at 51 without truncating or selecting", () => {
    const controls = Array.from(
      { length: WEBMCP_KIT_LIMIT },
      (_, index) => `<button data-tier="kit-${index}" aria-pressed="false">Kit ${index}</button>`,
    ).join("");
    page(controls);
    const { list, select } = registeredTools();
    const complete = list.execute({});
    expectListContract(complete);
    expect(complete).toMatchObject({ ok: true, returned: WEBMCP_KIT_LIMIT });
    document
      .querySelector("main")
      ?.insertAdjacentHTML(
        "beforeend",
        '<button data-tier="extra" aria-pressed="false">Extra</button>',
      );
    const click = vi.fn();
    kitButton("kit-0").addEventListener("click", click);
    const overflow = list.execute({});
    expectListContract(overflow);
    expect(overflow).toMatchObject({ ok: false, error: { code: "page_too_large" } });
    expect(overflow).not.toHaveProperty("kits");
    const selected = select.execute({ kit_code: "kit-0" });
    expectSelectContract(selected);
    expect(selected).toMatchObject({ ok: false, error: { code: "page_too_large" } });
    expect(click).not.toHaveBeenCalled();
  });

  it("rejects duplicate visible codes rather than selecting the first match", () => {
    page(
      '<button data-tier="match-kit" aria-pressed="false">First</button><button data-tier="match-kit" aria-pressed="true">Second</button>',
    );
    const { list, select } = registeredTools();
    const clicks = vi.fn();
    document
      .querySelectorAll("button")
      .forEach((button) => button.addEventListener("click", clicks));
    expect(list.execute({})).toMatchObject({ ok: false, error: { code: "ambiguous_page" } });
    expect(select.execute({ kit_code: "match-kit" })).toMatchObject({
      ok: false,
      error: { code: "ambiguous_page" },
    });
    expect(clicks).not.toHaveBeenCalled();
  });

  it("ignores a hidden first match and clicks the sole eligible matching button", () => {
    page(
      '<button hidden data-tier="match-kit" aria-pressed="false">Hidden</button><button data-tier="match-kit" aria-pressed="false">Visible</button>',
    );
    const buttons = document.querySelectorAll("button");
    const hidden = vi.fn();
    const visible = vi.fn();
    buttons[0].addEventListener("click", hidden);
    buttons[1].addEventListener("click", visible);
    const { select } = registeredTools();
    expectSelectContract(select.execute({ kit_code: "match-kit" }));
    expect(hidden).not.toHaveBeenCalled();
    expect(visible).toHaveBeenCalledTimes(1);
  });

  it.each([
    '<button data-tier="BAD CODE" aria-pressed="false">Malformed</button>',
    '<button data-tier="match-kit">Missing state</button>',
    '<button data-tier="match-kit" aria-pressed="mixed">Ambiguous state</button>',
  ])(
    "rejects malformed visible evidence instead of turning it into a false state: %s",
    (markup) => {
      page(markup);
      const result = readVisibleProductKits(document);
      expectListContract(result);
      expect(result).toMatchObject({ ok: false, error: { code: "page_unavailable" } });
      expect(result).not.toHaveProperty("kits");
    },
  );
});

describe("page, cancellation and failure boundaries", () => {
  it.each(["/store", "/admin/store", "/orders", "/product/another-product"])(
    "refuses stale page callbacks at %s without touching controls",
    (path) => {
      const { list, select } = registeredTools();
      const click = vi.fn();
      kitButton().addEventListener("click", click);
      window.history.replaceState(null, "", path);
      expect(list.execute({})).toMatchObject({ ok: false, error: { code: "page_unavailable" } });
      expect(select.execute({ kit_code: "match-kit" })).toMatchObject({
        ok: false,
        error: { code: "page_unavailable" },
      });
      expect(click).not.toHaveBeenCalled();
    },
  );

  it("refuses multiple product roots instead of trusting the first matching marker", () => {
    const { list, select } = registeredTools();
    document.body.insertAdjacentHTML(
      "beforeend",
      `<section data-webmcp-product-slug="${slug}"></section>`,
    );
    expect(list.execute({})).toMatchObject({ ok: false, error: { code: "page_unavailable" } });
    expect(select.execute({ kit_code: "match-kit" })).toMatchObject({
      ok: false,
      error: { code: "page_unavailable" },
    });
  });

  it("rechecks the live DOM after registration and never treats a failed read as an empty list", () => {
    const { list, select } = registeredTools();
    const click = vi.fn();
    kitButton().addEventListener("click", click);
    document.querySelector("main")?.setAttribute("inert", "");
    expect(list.execute({})).toMatchObject({ ok: false, error: { code: "page_unavailable" } });
    expect(select.execute({ kit_code: "match-kit" })).toMatchObject({
      ok: false,
      error: { code: "page_unavailable" },
    });
    expect(click).not.toHaveBeenCalled();
  });

  it("reports a constant safe read error without leaking a DOM exception or logging it", () => {
    const { list, select } = registeredTools();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(document, "querySelectorAll").mockImplementation(() => {
      throw new Error("SECRET-DOM-SENTINEL");
    });
    const listed = list.execute({});
    const selected = select.execute({ kit_code: "match-kit" });
    expectListContract(listed);
    expectSelectContract(selected);
    expect(listed).toMatchObject({
      ok: false,
      error: { code: "page_unavailable", outcome: "not_applied" },
    });
    expect(selected).toMatchObject({
      ok: false,
      error: { code: "page_unavailable", outcome: "not_applied" },
    });
    expect(JSON.stringify([listed, selected])).not.toContain("SECRET");
    expect(warn).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });

  it("reports an unverified outcome after a click attempt throws, without suggesting safe reapplication", () => {
    const { select } = registeredTools();
    const button = kitButton();
    const click = vi.spyOn(button, "click").mockImplementation(() => {
      button.setAttribute("aria-pressed", "true");
      throw new Error("SECRET-AFTER-ACTION");
    });
    const result = select.execute({ kit_code: "match-kit" });
    expectSelectContract(result);
    expect(result).toMatchObject({
      ok: false,
      error: { code: "selection_unverified", outcome: "unverified" },
    });
    expect(click).toHaveBeenCalledTimes(1);
    expect(button.getAttribute("aria-pressed")).toBe("true");
    expect(JSON.stringify(result)).not.toContain("SECRET");
  });

  it("aborts both registrations and refuses later direct callback invocations", () => {
    const { list, select, cleanup, signals } = registeredTools();
    const click = vi.fn();
    kitButton().addEventListener("click", click);
    cleanup();
    expect(signals).toHaveLength(2);
    expect(signals.every((signal) => signal.aborted)).toBe(true);
    const listed = list.execute({});
    const selected = select.execute({ kit_code: "match-kit" });
    expectListContract(listed);
    expectSelectContract(selected);
    expect(listed).toMatchObject({ error: { code: "execution_cancelled" } });
    expect(selected).toMatchObject({
      error: { code: "execution_cancelled", outcome: "not_applied" },
    });
    expect(click).not.toHaveBeenCalled();
  });

  it("honors a browser execution signal already aborted before an action", () => {
    const { select } = registeredTools();
    const controller = new AbortController();
    controller.abort();
    const click = vi.fn();
    kitButton().addEventListener("click", click);
    const result = select.execute({ kit_code: "match-kit" }, { signal: controller.signal });
    expectSelectContract(result);
    expect(result).toMatchObject({
      error: { code: "execution_cancelled", outcome: "not_applied" },
    });
    expect(click).not.toHaveBeenCalled();
  });

  it("keeps ordinary page selection usable when WebMCP is unsupported or registration fails", async () => {
    const button = kitButton();
    const clicks = vi.fn();
    button.addEventListener("click", clicks);
    expect(() => registerProductWebMcpTools(document)()).not.toThrow();
    Object.defineProperty(document, "modelContext", {
      configurable: true,
      value: {
        registerTool: () => {
          throw new Error("unsupported trial");
        },
      },
    });
    expect(() => registerProductWebMcpTools(document)()).not.toThrow();
    Object.defineProperty(document, "modelContext", {
      configurable: true,
      value: { registerTool: () => Promise.reject(new Error("unsupported trial")) },
    });
    expect(() => registerProductWebMcpTools(document)()).not.toThrow();
    await Promise.resolve();
    button.click();
    expect(clicks).toHaveBeenCalledTimes(1);
    expectSelectContract(selectVisibleProductKit(document, { kit_code: "match-kit" }));
  });

  it("retains the navigator feature-detection fallback", () => {
    const tools: ProductWebMcpTool[] = [];
    Object.defineProperty(navigator, "modelContext", {
      configurable: true,
      value: {
        registerTool: (tool: ProductWebMcpTool) => {
          tools.push(tool);
        },
      },
    });
    const cleanup = registerProductWebMcpTools(document);
    expect(tools.map((tool) => tool.name)).toEqual([
      "ilwir_store_list_visible_kits",
      "ilwir_store_select_visible_kit",
    ]);
    expectListContract(tools[0].execute({}));
    cleanup();
  });
});
