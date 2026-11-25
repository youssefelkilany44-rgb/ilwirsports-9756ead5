import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { MediaAsset } from "@/lib/store/media-library";
import type { ProductMediaSlotRequest } from "@/lib/store/product-media-slots";
import type {
  readProductMediaSlotsFn,
  previewProductMediaSlotFn,
} from "@/lib/store/product-media-slots.functions";

type Saved = Awaited<ReturnType<typeof readProductMediaSlotsFn>>;
type Proposal = Awaited<ReturnType<typeof previewProductMediaSlotFn>>;
type ConfirmData = { request: ProductMediaSlotRequest; token: string };
type CallOptions<Data = unknown> = { data: Data; fetch?: typeof globalThis.fetch };

const h = vi.hoisted(() => ({
  actor: "03000000-0000-4000-8000-000000000001",
  epoch: 0,
  confirmed: true,
  loading: false,
  sessionActor: null as string | null,
  token: "fixture-product-session-a",
  listeners: new Set<() => void>(),
  read: vi.fn(),
  preview: vi.fn(),
  confirm: vi.fn(),
  receipt: vi.fn(),
  network: vi.fn(),
  choose: null as ((asset: MediaAsset) => void) | null,
}));
function snapshot() {
  return {
    user: { id: h.actor },
    session: { user: { id: h.sessionActor ?? h.actor }, access_token: h.token },
    loading: h.loading,
    authConfirmed: h.confirmed,
    actorRevision: h.epoch,
  };
}
vi.mock("@/lib/auth", () => ({ useAuth: () => snapshot() }));
vi.mock("@/lib/auth-boot", () => ({
  authBoot: {
    getState: () => snapshot(),
    subscribe: (listener: () => void) => {
      h.listeners.add(listener);
      return () => h.listeners.delete(listener);
    },
  },
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/store/product-media-slots.functions", () => ({
  readProductMediaSlotsFn: h.read,
  previewProductMediaSlotFn: h.preview,
  confirmProductMediaSlotFn: h.confirm,
  getProductMediaSlotReceiptFn: h.receipt,
}));
vi.mock("@/components/admin/MediaLibrary", () => ({
  MediaLibrary: ({ onSelect }: { onSelect: (asset: MediaAsset) => void }) => {
    h.choose = onSelect;
    return <p>Fixture product media picker</p>;
  },
}));
import { ProductMediaSlots } from "@/components/admin/ProductMediaSlots";

const actorA = "03000000-0000-4000-8000-000000000001";
const actorB = "03000000-0000-4000-8000-000000000002";
const productA = "03000000-0000-4000-8000-000000000011";
const productB = "03000000-0000-4000-8000-000000000012";
const galleryId = "03000000-0000-4000-8000-000000000021";
const variantId = "03000000-0000-4000-8000-000000000031";
const galleryUrl = "https://cdn.example.test/fixtures/product-gallery.png";
const asset: MediaAsset = {
  id: "03000000-0000-4000-8000-000000000041",
  sha256: "b".repeat(64),
  path: "library/" + "b".repeat(64) + ".png",
  mime: "image/png",
  bytes: 16,
  name: "Selected fixture artwork",
  folder: "fixtures",
  alt: "Fixture product artwork",
  focal_x: 0.5,
  focal_y: 0.5,
  version: 1,
  archived: false,
  publicUrl: "https://cdn.example.test/fixtures/product-library.png",
};
const staleAsset: MediaAsset = {
  ...asset,
  id: "03000000-0000-4000-8000-000000000042",
  name: "Obsolete fixture artwork",
  publicUrl: "https://cdn.example.test/fixtures/obsolete-library.png",
};
function saved(productId = productA): Saved {
  return {
    product: { id: productId, title: "Fixture product", slug: "fixture-product", status: "draft" },
    gallery: [{ id: galleryId, url: galleryUrl, alt: "Fixture gallery image", position: 0 }],
    variants: [{ id: variantId, size: "M", color: null, sku: "FIXTURE-M" }],
    slots: [
      {
        slot_key: "social",
        asset_id: null,
        gallery_image_id: galleryId,
        asset_path: null,
        version: 3,
      },
    ],
  };
}
function previewResult(input: ProductMediaSlotRequest): Proposal {
  const source = input.assetId
    ? { url: asset.publicUrl, alt: asset.alt, sourceId: input.assetId, sha256: asset.sha256 }
    : input.galleryImageId
      ? { url: galleryUrl, alt: "Fixture gallery image", sourceId: galleryId, sha256: null }
      : null;
  return {
    request: { ...input, sourceKey: source?.sha256 ?? source?.url ?? null },
    before: saved(input.productId).slots.find((row) => row.slot_key === input.slot) ?? null,
    source,
    token: "fixture-product-preview-confirmation",
  };
}
function slotReceipt(request: ProductMediaSlotRequest) {
  return {
    requestId: request.requestId,
    slot: {
      id: "03000000-0000-4000-8000-000000000051",
      product_id: request.productId,
      slot_key: request.slot,
      variant_id: request.slot.startsWith("variant:") ? request.slot.slice(8) : null,
      asset_id: request.assetId,
      gallery_image_id: request.galleryImageId,
      asset_path: request.assetId ? asset.path : null,
      version: request.expected + 1,
      updated_at: "2026-11-25T00:00:00+00:00",
    },
  };
}
function confirmation(request: ProductMediaSlotRequest) {
  const receipt = slotReceipt(request);
  return {
    receipt,
    state: { ...saved(request.productId), slots: [receipt.slot] },
  };
}
function lastConfirmData(): ConfirmData {
  return (h.confirm.mock.calls.at(-1)?.[0] as CallOptions<ConfirmData>).data;
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
function notifyAuth(actor = h.actor, epoch = h.epoch) {
  h.actor = actor;
  h.epoch = epoch;
  for (const listener of h.listeners) listener();
}
function aba() {
  notifyAuth(actorB, 1);
  notifyAuth(actorA, 2);
}
function page(productId = productA) {
  return <ProductMediaSlots productId={productId} />;
}
function openDisclosure(container: HTMLElement) {
  const details = container.querySelector("details");
  if (details) details.open = true;
}
function mount(productId = productA, strict = false) {
  const view = render(page(productId), { reactStrictMode: strict });
  openDisclosure(view.container);
  return view;
}
async function loadSaved() {
  fireEvent.click(screen.getByRole("button", { name: "Load saved slots" }));
  await waitFor(() => expect(screen.getByLabelText("Artwork placement")).toBeEnabled());
}
async function previewSaved() {
  await loadSaved();
  fireEvent.change(screen.getByLabelText("Existing gallery image"), {
    target: { value: galleryId },
  });
  fireEvent.click(screen.getByRole("button", { name: "Preview assignment" }));
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Apply slot change" })).toBeEnabled(),
  );
}
async function makeUncertain() {
  await previewSaved();
  h.confirm.mockRejectedValueOnce(new Error("Fixture interrupted confirmation"));
  fireEvent.click(screen.getByRole("button", { name: "Apply slot change" }));
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Retry exact request" })).toBeEnabled(),
  );
}
function retainedSelection() {
  fireEvent.click(screen.getByRole("button", { name: "Choose verified library image" }));
  if (!h.choose) throw new Error("Fixture media callback unavailable");
  return h.choose;
}
function delayEmission(
  operation: "read" | "preview" | "confirm" | "receipt",
  middleware: ReturnType<typeof deferred<void>>,
  oldToken?: string,
) {
  h[operation].mockImplementationOnce(async (options: CallOptions) => {
    await middleware.promise;
    await (options.fetch ?? globalThis.fetch)(
      "https://app.example.test/_serverFn/product-media-" + operation,
      {
        method: operation === "read" || operation === "receipt" ? "GET" : "POST",
        headers: { Authorization: "Bearer " + (oldToken ?? h.token) },
      },
    );
    if (operation === "read") return saved((options.data as { productId: string }).productId);
    if (operation === "preview") return previewResult(options.data as ProductMediaSlotRequest);
    if (operation === "confirm") return confirmation((options.data as ConfirmData).request);
    return slotReceipt(lastConfirmData().request);
  });
}
beforeEach(() => {
  h.actor = actorA;
  h.epoch = 0;
  h.confirmed = true;
  h.loading = false;
  h.sessionActor = null;
  h.token = "fixture-product-session-a";
  h.listeners.clear();
  h.choose = null;
  for (const fn of [h.read, h.preview, h.confirm, h.receipt, h.network]) fn.mockReset();
  h.read.mockImplementation(async ({ data }: CallOptions<{ productId: string }>) =>
    saved(data.productId),
  );
  h.preview.mockImplementation(async ({ data }: CallOptions<ProductMediaSlotRequest>) =>
    previewResult(data),
  );
  h.confirm.mockImplementation(async ({ data }: CallOptions<ConfirmData>) =>
    confirmation(data.request),
  );
  h.receipt.mockImplementation(async () => slotReceipt(lastConfirmData().request));
  h.network.mockImplementation(async () => new Response("{}", { status: 200 }));
  vi.stubGlobal("fetch", h.network);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Product artwork slots authenticated request lifetime", () => {
  it("preserves canonical same-actor preview, confirmation and read-back", async () => {
    mount();
    await previewSaved();
    const previewData = (h.preview.mock.calls[0][0] as CallOptions<ProductMediaSlotRequest>).data;
    expect(previewData).toEqual({
      productId: productA,
      slot: "social",
      expected: 3,
      requestId: expect.stringMatching(/^[a-f0-9-]{36}$/),
      assetId: null,
      galleryImageId: galleryId,
    });
    fireEvent.click(screen.getByRole("button", { name: "Apply slot change" }));
    expect(
      await screen.findByText("Saved and read back. Receipt: " + previewData.requestId),
    ).toBeInTheDocument();
    expect(lastConfirmData()).toEqual({
      request: { ...previewData, sourceKey: galleryUrl },
      token: "fixture-product-preview-confirmation",
    });
    expect(screen.getByText(/Saved revision: 4/)).toBeInTheDocument();
  });

  it("preserves explicit clear-to-fallback confirmation", async () => {
    mount();
    await loadSaved();
    fireEvent.click(screen.getByRole("button", { name: "Preview clear" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Apply slot change" })).toBeEnabled(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Apply slot change" }));
    await screen.findByText(/Saved and read back/);
    expect(lastConfirmData().request).toEqual(
      expect.objectContaining({
        productId: productA,
        slot: "social",
        expected: 3,
        assetId: null,
        galleryImageId: null,
        sourceKey: null,
      }),
    );
    expect(screen.getByText(/Saved revision: 4.*Using fallback/)).toBeInTheDocument();
  });

  it("keeps the committed confirmation receipt when current-state read-back is unavailable", async () => {
    mount();
    await previewSaved();
    h.confirm.mockImplementationOnce(async ({ data }: CallOptions<ConfirmData>) => ({
      receipt: slotReceipt(data.request),
      state: null,
    }));
    fireEvent.click(screen.getByRole("button", { name: "Apply slot change" }));
    const request = lastConfirmData().request;
    await screen.findByText("Committed; refresh saved state. Receipt: " + request.requestId);
    expect(screen.getByRole("button", { name: "Load saved slots" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: "Retry exact request" })).toBeNull();
    expect(h.confirm).toHaveBeenCalledTimes(1);
    expect(h.read).toHaveBeenCalledTimes(1);
  });

  it("hides controls for an unconfirmed optimistic account", () => {
    h.confirmed = false;
    const view = mount();
    expect(view.container.querySelector("details")).toBeNull();
    expect(h.read).not.toHaveBeenCalled();
  });

  it.each(["loading", "mismatched session"] as const)(
    "keeps the existing %s authentication gate",
    (state) => {
      if (state === "loading") h.loading = true;
      else h.sessionActor = actorB;
      const view = mount();
      expect(view.container.querySelector("details")).toBeNull();
      expect(h.read).not.toHaveBeenCalled();
    },
  );

  it("discards a late read after A-B-A even before React commits the new auth snapshot", async () => {
    const pending = deferred<Saved>();
    h.read.mockReturnValueOnce(pending.promise);
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Load saved slots" }));
    act(aba);
    await act(async () => pending.resolve(saved()));
    expect(screen.queryByLabelText("Artwork placement")).toBeNull();
  });

  it("discards a late preview after an authoritative actor change before a parent rerender", async () => {
    const pending = deferred<Proposal>();
    mount();
    await loadSaved();
    h.preview.mockReturnValueOnce(pending.promise);
    fireEvent.change(screen.getByLabelText("Existing gallery image"), {
      target: { value: galleryId },
    });
    fireEvent.click(screen.getByRole("button", { name: "Preview assignment" }));
    const input = (h.preview.mock.calls[0][0] as CallOptions<ProductMediaSlotRequest>).data;
    act(aba);
    await act(async () => pending.resolve(previewResult(input)));
    expect(screen.queryByRole("button", { name: "Apply slot change" })).toBeNull();
  });

  it("does not publish an old confirmation success into an obsolete account lifetime", async () => {
    const pending = deferred<ReturnType<typeof confirmation>>();
    mount();
    await previewSaved();
    h.confirm.mockReturnValueOnce(pending.promise);
    fireEvent.click(screen.getByRole("button", { name: "Apply slot change" }));
    const request = lastConfirmData().request;
    act(() => notifyAuth(actorB, 1));
    await act(async () => pending.resolve(confirmation(request)));
    expect(screen.queryByText(/Saved and read back/)).toBeNull();
    expect(screen.queryByText(/Saved revision: 4/)).toBeNull();
  });

  it("suppresses a stale error and permits the replacement account to load", async () => {
    const pending = deferred<Saved>();
    h.read.mockReturnValueOnce(pending.promise);
    const view = mount();
    fireEvent.click(screen.getByRole("button", { name: "Load saved slots" }));
    act(aba);
    await act(async () => pending.reject(new Error("Fixture private obsolete backend detail")));
    expect(screen.queryByRole("alert")).toBeNull();
    view.rerender(page());
    openDisclosure(view.container);
    await loadSaved();
    expect(screen.getByLabelText("Artwork placement")).toBeEnabled();
  });

  it("ignores a retained library selection immediately after an auth boundary", async () => {
    mount();
    await loadSaved();
    const choose = retainedSelection();
    act(aba);
    act(() => choose(staleAsset));
    expect(screen.queryByText(staleAsset.name)).toBeNull();
    expect(h.preview).not.toHaveBeenCalled();
  });

  it("ignores a closed picker callback after a new picker has opened", async () => {
    mount();
    await loadSaved();
    const obsolete = retainedSelection();
    fireEvent.click(screen.getByRole("button", { name: "Close library" }));
    const current = retainedSelection();
    act(() => obsolete(staleAsset));
    expect(screen.queryByText(staleAsset.name)).toBeNull();
    expect(screen.getByText("Fixture product media picker")).toBeInTheDocument();
    act(() => current(asset));
    expect(screen.getByText(asset.name)).toBeInTheDocument();
    expect(screen.queryByText("Fixture product media picker")).toBeNull();
  });

  it("rejects a retained picker callback during a newer read operation", async () => {
    mount();
    await loadSaved();
    const choose = retainedSelection();
    const pending = deferred<Saved>();
    h.read.mockReturnValueOnce(pending.promise);
    fireEvent.click(screen.getByRole("button", { name: "Load saved slots" }));
    act(() => choose(staleAsset));
    expect(screen.queryByText(staleAsset.name)).toBeNull();
    await act(async () => pending.resolve(saved()));
    expect(screen.queryByText(staleAsset.name)).toBeNull();
  });

  it("keeps the exact uncertain request and token despite a stale selection, then retries them", async () => {
    mount();
    await loadSaved();
    const choose = retainedSelection();
    act(() => choose(asset));
    fireEvent.click(screen.getByRole("button", { name: "Preview assignment" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Apply slot change" })).toBeEnabled(),
    );
    h.confirm.mockRejectedValueOnce(new Error("Fixture interrupted confirmation"));
    fireEvent.click(screen.getByRole("button", { name: "Apply slot change" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Retry exact request" })).toBeEnabled(),
    );
    const exact = structuredClone(lastConfirmData());
    act(() => choose(staleAsset));
    expect(screen.queryByText(staleAsset.name)).toBeNull();
    expect(screen.getByRole("button", { name: "Retry exact request" })).toBeEnabled();
    expect(screen.getByLabelText("Artwork placement")).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Retry exact request" }));
    await screen.findByText("Saved and read back. Receipt: " + exact.request.requestId);
    expect(lastConfirmData()).toEqual(exact);
    expect(h.preview).toHaveBeenCalledTimes(1);
    expect(h.confirm).toHaveBeenCalledTimes(2);
  });

  it("keeps an unresolved receipt attached to the same request and blocks new edits", async () => {
    mount();
    await makeUncertain();
    const exact = structuredClone(lastConfirmData());
    h.receipt.mockResolvedValueOnce(null);
    fireEvent.click(screen.getByRole("button", { name: "Recover receipt" }));
    await screen.findByText("No receipt found yet. Recheck before starting a new request.");
    expect(h.receipt).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: { productId: productA, requestId: exact.request.requestId },
      }),
    );
    expect(screen.getByRole("button", { name: "Retry exact request" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Load saved slots" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    expect(h.preview).toHaveBeenCalledTimes(1);
    expect(lastConfirmData()).toEqual(exact);
  });

  it("recovers a committed receipt without replaying the mutation", async () => {
    mount();
    await makeUncertain();
    const request = lastConfirmData().request;
    h.read.mockResolvedValueOnce(confirmation(request).state);
    fireEvent.click(screen.getByRole("button", { name: "Recover receipt" }));
    await screen.findByText("Committed receipt recovered. Refresh the saved slots.");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Load saved slots" })).toBeEnabled(),
    );
    expect(screen.getByText(/Saved revision: 4/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry exact request" })).toBeNull();
    expect(h.confirm).toHaveBeenCalledTimes(1);
    expect(h.read).toHaveBeenLastCalledWith(
      expect.objectContaining({ data: { productId: productA } }),
    );
  });

  it("keeps a truthful committed receipt when the recovery read-back is unavailable", async () => {
    mount();
    await makeUncertain();
    h.read.mockRejectedValueOnce(new Error("Fixture read-back unavailable"));
    fireEvent.click(screen.getByRole("button", { name: "Recover receipt" }));
    await screen.findByText("Committed receipt recovered. Refresh the saved slots.");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Load saved slots" })).toBeEnabled(),
    );
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("button", { name: "Retry exact request" })).toBeNull();
    expect(h.confirm).toHaveBeenCalledTimes(1);
  });

  it.each(["unmount", "replacement product"] as const)(
    "blocks a stale receipt's follow-up read after %s",
    async (transition) => {
      const pending = deferred<ReturnType<typeof slotReceipt>>();
      const view = mount();
      await makeUncertain();
      const request = lastConfirmData().request;
      h.receipt.mockReturnValueOnce(pending.promise);
      fireEvent.click(screen.getByRole("button", { name: "Recover receipt" }));
      if (transition === "unmount") view.unmount();
      else {
        view.rerender(page(productB));
        openDisclosure(view.container);
        await loadSaved();
      }
      const callsBeforeResolution = h.read.mock.calls.length;
      await act(async () => pending.resolve(slotReceipt(request)));
      expect(h.read).toHaveBeenCalledTimes(callsBeforeResolution);
      if (transition !== "unmount") {
        expect(h.read).toHaveBeenLastCalledWith(
          expect.objectContaining({ data: { productId: productB } }),
        );
        expect(screen.queryByText(/Committed receipt recovered/)).toBeNull();
      }
    },
  );

  it("does not let an obsolete finally unlock a pending read for a replacement product", async () => {
    const oldRead = deferred<Saved>(),
      currentRead = deferred<Saved>();
    h.read.mockReturnValueOnce(oldRead.promise).mockReturnValueOnce(currentRead.promise);
    const view = mount();
    fireEvent.click(screen.getByRole("button", { name: "Load saved slots" }));
    view.rerender(page(productB));
    openDisclosure(view.container);
    fireEvent.click(screen.getByRole("button", { name: "Load saved slots" }));
    await act(async () => oldRead.reject(new Error("Fixture obsolete read error")));
    expect(screen.getByRole("button", { name: "Load saved slots" })).toBeDisabled();
    expect(screen.getByText("Working…")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
    await act(async () => currentRead.resolve(saved(productB)));
    expect(screen.getByRole("button", { name: "Load saved slots" })).toBeEnabled();
  });

  it.each(["read", "preview", "confirm", "receipt"] as const)(
    "fences delayed %s middleware at actual network emission after A-B-A",
    async (operation) => {
      mount();
      if (operation === "preview") {
        await loadSaved();
        fireEvent.change(screen.getByLabelText("Existing gallery image"), {
          target: { value: galleryId },
        });
      } else if (operation === "confirm") await previewSaved();
      else if (operation === "receipt") await makeUncertain();
      const middleware = deferred<void>();
      delayEmission(operation, middleware);
      const labels = {
        read: "Load saved slots",
        preview: "Preview assignment",
        confirm: "Apply slot change",
        receipt: "Recover receipt",
      };
      fireEvent.click(screen.getByRole("button", { name: labels[operation] }));
      act(aba);
      await act(async () => middleware.resolve());
      expect(h.network).not.toHaveBeenCalled();
    },
  );

  it.each(["unmount", "replacement product"] as const)(
    "blocks delayed confirmation emission after %s",
    async (transition) => {
      const view = mount();
      await previewSaved();
      const middleware = deferred<void>();
      delayEmission("confirm", middleware);
      fireEvent.click(screen.getByRole("button", { name: "Apply slot change" }));
      if (transition === "unmount") view.unmount();
      else {
        view.rerender(page(productB));
        openDisclosure(view.container);
      }
      await act(async () => middleware.resolve());
      expect(h.network).not.toHaveBeenCalled();
    },
  );

  it("allows a refreshed current same-actor token at actual confirmation emission", async () => {
    mount();
    await previewSaved();
    const middleware = deferred<void>();
    delayEmission("confirm", middleware);
    fireEvent.click(screen.getByRole("button", { name: "Apply slot change" }));
    const exact = structuredClone(lastConfirmData());
    act(() => {
      h.token = "fixture-product-refreshed-token";
      notifyAuth();
    });
    await act(async () => middleware.resolve());
    await screen.findByText("Saved and read back. Receipt: " + exact.request.requestId);
    expect(h.network).toHaveBeenCalledExactlyOnceWith(
      expect.any(String),
      expect.objectContaining({
        headers: { Authorization: "Bearer fixture-product-refreshed-token" },
      }),
    );
    expect(lastConfirmData()).toEqual(exact);
  });

  it("rejects an obsolete same-actor Bearer without losing the exact retry", async () => {
    mount();
    await previewSaved();
    const middleware = deferred<void>();
    delayEmission("confirm", middleware, h.token);
    fireEvent.click(screen.getByRole("button", { name: "Apply slot change" }));
    const exact = structuredClone(lastConfirmData());
    act(() => {
      h.token = "fixture-product-refreshed-token";
      notifyAuth();
    });
    await act(async () => middleware.resolve());
    expect(h.network).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Media slot unavailable or changed. Reload saved slots and preview again.",
    );
    expect(screen.getByRole("button", { name: "Retry exact request" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Retry exact request" }));
    await screen.findByText("Saved and read back. Receipt: " + exact.request.requestId);
    expect(lastConfirmData()).toEqual(exact);
  });

  it("hides an unconfirmed lifetime and allows a fresh confirmed mount without replaying its old read", async () => {
    const pending = deferred<Saved>();
    h.read.mockReturnValueOnce(pending.promise);
    const view = mount();
    fireEvent.click(screen.getByRole("button", { name: "Load saved slots" }));
    act(() => {
      h.confirmed = false;
      notifyAuth();
    });
    view.rerender(page());
    expect(view.container.querySelector("details")).toBeNull();
    await act(async () => pending.resolve(saved()));
    act(() => {
      h.confirmed = true;
      notifyAuth();
    });
    view.rerender(page());
    openDisclosure(view.container);
    expect(screen.queryByLabelText("Artwork placement")).toBeNull();
    await loadSaved();
    expect(h.read).toHaveBeenCalledTimes(2);
  });

  it("supports root StrictMode and cleans its auth subscription on unmount", async () => {
    const view = mount(productA, true);
    await previewSaved();
    fireEvent.click(screen.getByRole("button", { name: "Apply slot change" }));
    await screen.findByText(/Saved and read back/);
    expect(h.read).toHaveBeenCalledTimes(1);
    expect(h.confirm).toHaveBeenCalledTimes(1);
    view.unmount();
    expect(h.listeners.size).toBe(0);
  });
});
