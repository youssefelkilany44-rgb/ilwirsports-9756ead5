// @vitest-environment happy-dom
/**
 * Real publication confirmation component and Radix dialog, with only the
 * server-function transport replaced. The authority/token/SQL contracts have
 * separate tests; these exercise staff-visible approval and recovery behavior.
 * No network, database, clock manipulation, or source-string assertions.
 */
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import {
  ProductPublicationConfirmation,
  type ProductPublicationReceipt,
} from "@/routes/admin.store.products/-product-publication-confirmation";

const transport = vi.hoisted(() => ({ preview: vi.fn(), confirm: vi.fn() }));

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/store/product-publication.functions", () => ({
  previewProductPublicationFn: transport.preview,
  confirmProductPublicationFn: transport.confirm,
}));

const PRODUCT_ID = "11111111-1111-4111-8111-111111111111";
const AUDIT_ID = "55555555-5555-4555-8555-555555555555";
// Opaque transport fixtures: signature validity is tested by the real authority suite.
const TOKEN = "v1.nonce-a.expiry-a.target-a.fingerprint-a.signature-a";
const NEXT_TOKEN = "v1.nonce-b.expiry-b.target-a.fingerprint-b.signature-b";

const BASE_PREVIEW = {
  product_id: PRODUCT_ID,
  title: "Verified Training Jersey",
  publishable: true,
  reasons: [] as string[],
  publication_revision: "a".repeat(32),
  configuration_revision: "b".repeat(32),
  effective_payment_rails: { hitpay: true, whatsapp: false, duitnow: false },
  payment_rail_diagnostics: [
    { rail: "hitpay", saved: true, global_enabled: true, provider_configured: true,
      domain_allowed: true, effective: true, reason: "available" },
    { rail: "whatsapp", saved: true, global_enabled: false, provider_configured: false,
      domain_allowed: true, effective: false, reason: "global_disabled" },
    { rail: "duitnow", saved: false, global_enabled: true, provider_configured: true,
      domain_allowed: true, effective: false, reason: "product_disabled" },
  ],
  confirm_token: TOKEN as string | undefined,
  next_action: "Approve this exact publication, then confirm with the returned token.",
};

function preview(overrides: Partial<typeof BASE_PREVIEW> = {}) {
  return structuredClone({ ...BASE_PREVIEW, ...overrides });
}

function receipt(overrides: Partial<ProductPublicationReceipt> = {}): ProductPublicationReceipt {
  return {
    id: PRODUCT_ID,
    published: true,
    committed_published: true,
    changed: true,
    committed_changed: true,
    replayed: false,
    audit_id: AUDIT_ID,
    read_back: "verified",
    ...overrides,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function mount() {
  const callbacks = {
    onOpenChange: vi.fn(),
    onPendingChange: vi.fn(),
    onUnresolvedChange: vi.fn(),
    onPublished: vi.fn(),
  };
  let props = { productId: PRODUCT_ID, review: 1, open: true, ...callbacks };
  const view = render(<ProductPublicationConfirmation {...props} />);
  return {
    ...callbacks,
    update(changes: Partial<Pick<typeof props, "productId" | "review" | "open">>) {
      props = { ...props, ...changes };
      // Hiding the controlled dialog must not unmount the owning component.
      view.rerender(<ProductPublicationConfirmation {...props} />);
    },
  };
}

async function ready() {
  await waitFor(() => expect(screen.getByRole("button", { name: "Confirm publication" })).toBeEnabled());
}

async function click(name: string) {
  await act(async () => { fireEvent.click(screen.getByRole("button", { name, exact: true })); });
}

function expectTokenCall(call: number, token = TOKEN) {
  expect(transport.confirm).toHaveBeenNthCalledWith(call, {
    data: { productId: PRODUCT_ID, confirmToken: token },
  });
}

beforeEach(() => {
  transport.preview.mockReset().mockResolvedValue(preview());
  transport.confirm.mockReset().mockResolvedValue(receipt());
});

afterEach(() => { cleanup(); });

describe("publication review and explicit approval", () => {
  it("reads the saved preview and diagnostics without publishing or signalling success", async () => {
    const ui = mount();
    await ready();
    expect(transport.preview).toHaveBeenCalledTimes(1);
    expect(transport.preview).toHaveBeenCalledWith({ data: { productId: PRODUCT_ID } });
    expect(screen.getByText("Verified Training Jersey")).toBeVisible();
    expect(screen.getByText("Available payment methods: HitPay.")).toBeVisible();
    expect(screen.getByText("WhatsApp: Global switch is off")).toBeVisible();
    expect(screen.getByText("DuitNow QR: Product preference is off")).toBeVisible();
    expect(screen.getByText(/FAQ and pillar edits remain in their private draft/)).toBeVisible();
    expect(transport.confirm).not.toHaveBeenCalled();
    expect(ui.onPublished).not.toHaveBeenCalled();
    expect(ui.onOpenChange).not.toHaveBeenCalled();
  });

  it.each([
    { label: "no token", token: undefined },
    { label: "a leftover token", token: TOKEN },
  ])("shows every blocker and refuses an unpublishable preview with $label", async ({ token }) => {
    transport.preview.mockResolvedValue(preview({
      publishable: false,
      reasons: ["missing_image", "missing_alt", "payment_rail_unavailable"],
      // Readiness must gate the button independently of token-shaped data.
      confirm_token: token,
      effective_payment_rails: { hitpay: false, whatsapp: false, duitnow: false },
    }));
    const ui = mount();
    expect(await screen.findByText("Attach a stored product image.")).toBeVisible();
    expect(screen.getByText("Add alternative text to every image.")).toBeVisible();
    expect(screen.getByText("Configure at least one available payment method for this paid product.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Confirm publication" })).toBeDisabled();
    await click("Confirm publication");
    expect(transport.confirm).not.toHaveBeenCalled();
    expect(ui.onPublished).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Back to editor" })).toBeEnabled();
  });

  it("refuses confirmation when a nominally ready preview has no signed token", async () => {
    transport.preview.mockResolvedValue(preview({ confirm_token: undefined }));
    mount();
    expect(await screen.findByText("This preview has no confirmation. Request another preview.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Confirm publication" })).toBeDisabled();
    await click("Confirm publication");
    expect(transport.confirm).not.toHaveBeenCalled();
  });

  it("sends the exact preview token only after a separate click and returns the verified receipt", async () => {
    const committed = receipt();
    transport.confirm.mockResolvedValue(committed);
    const ui = mount();
    await ready();
    expect(transport.confirm).not.toHaveBeenCalled();
    await click("Confirm publication");
    await waitFor(() => expect(ui.onPublished).toHaveBeenCalledTimes(1));
    expect(transport.confirm).toHaveBeenCalledTimes(1);
    expectTokenCall(1);
    expect(ui.onPublished).toHaveBeenCalledWith(committed);
    expect(ui.onPendingChange.mock.calls.map(([pending]) => pending)).toEqual([true, false]);
    expect(ui.onUnresolvedChange).toHaveBeenLastCalledWith(false);
    expect(transport.preview).toHaveBeenCalledTimes(1);
  });

  it("does not interpret a failed preview as approval and recovers only after an explicit refresh", async () => {
    transport.preview.mockRejectedValueOnce(new Error("Saved product temporarily unavailable"));
    const ui = mount();
    expect(await screen.findByRole("alert")).toHaveTextContent("Saved product temporarily unavailable");
    expect(screen.getByRole("button", { name: "Confirm publication" })).toBeDisabled();
    expect(transport.confirm).not.toHaveBeenCalled();
    expect(ui.onUnresolvedChange).not.toHaveBeenCalledWith(true);
    await click("Refresh preview");
    await ready();
    expect(transport.preview).toHaveBeenCalledTimes(2);
    expect(transport.confirm).not.toHaveBeenCalled();
    expect(ui.onPublished).not.toHaveBeenCalled();
  });
});

describe("same-confirmation recovery", () => {
  it("keeps the exact token across a lost response and a hidden-but-mounted dialog", async () => {
    const replay = receipt({ replayed: true, changed: false });
    transport.confirm.mockRejectedValueOnce(new Error("Response lost after submission")).mockResolvedValueOnce(replay);
    const ui = mount();
    await ready();
    await click("Confirm publication");
    expect(await screen.findByText(/The request may have completed/)).toBeVisible();
    expect(ui.onUnresolvedChange).toHaveBeenLastCalledWith(true);
    expect(ui.onPublished).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Refresh preview" })).not.toBeInTheDocument();
    expect(transport.preview).toHaveBeenCalledTimes(1);

    await click("Back to editor");
    expect(ui.onOpenChange).toHaveBeenLastCalledWith(false);
    ui.update({ open: false });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    ui.update({ open: true });
    expect(await screen.findByRole("button", { name: "Check publication result" })).toBeEnabled();
    expect(transport.preview).toHaveBeenCalledTimes(1);
    expect(transport.confirm).toHaveBeenCalledTimes(1);
    await click("Check publication result");

    await waitFor(() => expect(ui.onPublished).toHaveBeenCalledWith(replay));
    expect(ui.onPublished).toHaveBeenCalledTimes(1);
    expectTokenCall(1);
    expectTokenCall(2);
    expect(ui.onUnresolvedChange).toHaveBeenLastCalledWith(false);
    expect(transport.preview).toHaveBeenCalledTimes(1);
  });

  it.each(["confirm_token_expired", "publication_busy"])("does not replace an uncertain approval when a later same-token retry reports %s", async (code) => {
    transport.confirm
      .mockRejectedValueOnce(new Error("Response lost"))
      .mockRejectedValueOnce(new Error(code))
      .mockResolvedValueOnce(receipt({ replayed: true, changed: false }));
    const ui = mount();
    await ready();
    await click("Confirm publication");
    await click("Check publication result");
    expect(await screen.findByRole("alert")).toHaveTextContent(code);
    expect(ui.onUnresolvedChange).toHaveBeenLastCalledWith(true);
    expect(screen.queryByRole("button", { name: "Refresh preview" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Check publication result" })).toBeEnabled();
    expect(transport.preview).toHaveBeenCalledTimes(1);
    expect(ui.onPublished).not.toHaveBeenCalled();
    await click("Check publication result");
    await waitFor(() => expect(ui.onPublished).toHaveBeenCalledTimes(1));
    expectTokenCall(1);
    expectTokenCall(2);
    expectTokenCall(3);
    expect(transport.preview).toHaveBeenCalledTimes(1);
  });

  it("keeps a durable receipt with unavailable read-back unresolved and reconciles the same token", async () => {
    transport.confirm.mockResolvedValueOnce(receipt({ published: null, read_back: "unavailable" }))
      .mockResolvedValueOnce(receipt({ replayed: true, changed: false }));
    const ui = mount();
    await ready();
    await click("Confirm publication");
    expect(await screen.findByText(/Publication is recorded, but its current state could not be verified/)).toBeVisible();
    expect(screen.getByText(`Receipt: ${AUDIT_ID}`)).toBeVisible();
    expect(ui.onPublished).not.toHaveBeenCalled();
    expect(ui.onUnresolvedChange).toHaveBeenLastCalledWith(true);
    expect(screen.queryByRole("button", { name: "Refresh preview" })).not.toBeInTheDocument();
    expect(transport.preview).toHaveBeenCalledTimes(1);
    await click("Check publication result");
    await waitFor(() => expect(ui.onPublished).toHaveBeenCalledTimes(1));
    expectTokenCall(1);
    expectTokenCall(2);
    expect(ui.onPublished.mock.calls[0][0]).toMatchObject({ read_back: "verified", published: true, replayed: true, changed: false });
  });
});

describe("definitive first-attempt refusals", () => {
  it.each(["confirm_token_stale", "confirm_token_expired", "confirm_token_invalid", "publication_busy"])(
    "%s permits an explicit fresh preview without automatically approving it",
    async (code) => {
      // Error.message alone is intentional: server transport may drop custom fields.
      transport.confirm.mockRejectedValueOnce(new Error(code));
      const ui = mount();
      await ready();
      await click("Confirm publication");
      expect(await screen.findByRole("alert")).toHaveTextContent(code);
      expect(screen.getByText(/Publication was refused/)).toBeVisible();
      expect(ui.onUnresolvedChange).not.toHaveBeenCalledWith(true);
      expect(screen.getByRole("button", { name: "Confirm publication" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Refresh preview" })).toBeEnabled();
      expect(transport.preview).toHaveBeenCalledTimes(1);
      expect(transport.confirm).toHaveBeenCalledTimes(1);

      transport.preview.mockResolvedValueOnce(preview({ confirm_token: NEXT_TOKEN }));
      await click("Refresh preview");
      await ready();
      expect(transport.preview).toHaveBeenCalledTimes(2);
      expect(transport.confirm).toHaveBeenCalledTimes(1);
      expect(ui.onPublished).not.toHaveBeenCalled();
      await click("Confirm publication");
      await waitFor(() => expect(ui.onPublished).toHaveBeenCalledTimes(1));
      expectTokenCall(1);
      expectTokenCall(2, NEXT_TOKEN);
    },
  );

  it.each([
    { label: "code", error: { code: "STAFF_REQUIRED", message: "Staff access required" } },
    { label: "name", error: { name: "StaffAccessError", message: "Staff role was revoked" } },
    { label: "message only", error: { message: "Staff access required" } },
  ])("a first staff refusal serialized by $label does not trap the editor as unresolved", async ({ error }) => {
    transport.confirm.mockRejectedValueOnce(error);
    const ui = mount();
    await ready();
    await click("Confirm publication");
    expect(await screen.findByRole("alert")).toHaveTextContent(error.message);
    expect(ui.onUnresolvedChange).not.toHaveBeenCalledWith(true);
    expect(ui.onPublished).not.toHaveBeenCalled();
    expect(screen.queryByText(/The request may have completed/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Back to editor" })).toBeEnabled();
    await click("Back to editor");
    expect(ui.onOpenChange).toHaveBeenLastCalledWith(false);
    expect(transport.confirm).toHaveBeenCalledTimes(1);
    expect(transport.preview).toHaveBeenCalledTimes(1);
  });

  it("recognizes a serialized readiness refusal without marking a possible commit", async () => {
    transport.confirm.mockRejectedValueOnce({ message: "Can't publish product: missing_asset" });
    const ui = mount();
    await ready();
    await click("Confirm publication");
    expect(await screen.findByRole("alert")).toHaveTextContent("missing_asset");
    expect(ui.onUnresolvedChange).not.toHaveBeenCalledWith(true);
    expect(ui.onPublished).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Refresh preview" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Confirm publication" })).toBeDisabled();
  });
});

describe("receipt truth and pending interaction", () => {
  it.each([true, false])("does not claim exact publication from a superseded receipt (currently published=%s)", async (published) => {
    transport.confirm.mockResolvedValueOnce(receipt({ published, read_back: "superseded" }));
    const ui = mount();
    await ready();
    await click("Confirm publication");
    expect(await screen.findByText(/Publication is recorded, but this product changed afterwards/)).toBeVisible();
    expect(screen.getByText(`Receipt: ${AUDIT_ID}`)).toBeVisible();
    expect(ui.onPublished).not.toHaveBeenCalled();
    expect(ui.onUnresolvedChange).toHaveBeenLastCalledWith(false);
    expect(screen.queryByRole("button", { name: "Confirm publication" })).not.toBeInTheDocument();
    expect(transport.preview).toHaveBeenCalledTimes(1);
    transport.preview.mockResolvedValueOnce(preview({ confirm_token: NEXT_TOKEN }));
    await click("Review current state");
    await ready();
    expect(transport.preview).toHaveBeenCalledTimes(2);
    expect(transport.confirm).toHaveBeenCalledTimes(1);
    expect(ui.onPublished).not.toHaveBeenCalled();
    await click("Confirm publication");
    await waitFor(() => expect(ui.onPublished).toHaveBeenCalledTimes(1));
    expectTokenCall(2, NEXT_TOKEN);
  });

  it("disables repeat submission, refresh and all close paths while confirmation is pending", async () => {
    const pending = deferred<ProductPublicationReceipt>();
    transport.confirm.mockReturnValueOnce(pending.promise);
    const ui = mount();
    await ready();
    await click("Confirm publication");
    expect(screen.getByRole("button", { name: "Checking publication…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Back to editor" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Refresh preview" })).toBeDisabled();
    expect(ui.onPendingChange).toHaveBeenLastCalledWith(true);
    await click("Checking publication…");
    await click("Back to editor");
    await click("Refresh preview");
    // The real Radix close button still requests a state change; the component must refuse it.
    await click("Close");
    await act(async () => { fireEvent.keyDown(document, { key: "Escape", code: "Escape" }); });
    expect(screen.getByRole("dialog")).toBeVisible();
    expect(ui.onOpenChange).not.toHaveBeenCalled();
    expect(transport.confirm).toHaveBeenCalledTimes(1);
    expect(transport.preview).toHaveBeenCalledTimes(1);
    expect(ui.onPublished).not.toHaveBeenCalled();

    await act(async () => { pending.resolve(receipt()); });
    await waitFor(() => expect(ui.onPublished).toHaveBeenCalledTimes(1));
    expect(ui.onPendingChange).toHaveBeenLastCalledWith(false);
    expect(screen.getByRole("button", { name: "Back to editor" })).toBeEnabled();
    await click("Close");
    expect(ui.onOpenChange).toHaveBeenLastCalledWith(false);
  });
});
