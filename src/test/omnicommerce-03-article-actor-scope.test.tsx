import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { MediaAsset } from "@/lib/store/media-library";

const h = vi.hoisted(() => ({
  actor: "03000000-0000-4000-8000-000000000001",
  epoch: 0,
  confirmed: true,
  listeners: new Set<() => void>(),
  read: vi.fn(),
  preview: vi.fn(),
  confirm: vi.fn(),
  applied: vi.fn(),
  network: vi.fn(),
  choose: null as ((asset: MediaAsset) => void) | null,
}));
function snapshot() {
  const user = { id: h.actor };
  return {
    user,
    session: { user, access_token: "fixture-account-session" },
    loading: false,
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
vi.mock("@/lib/store/article-artwork-policy.functions", () => ({
  readArticleArtworkPolicyFn: h.read,
  previewArticleArtworkPolicyFn: h.preview,
  confirmArticleArtworkPolicyFn: h.confirm,
}));
vi.mock("@/components/admin/MediaLibrary", () => ({
  MediaLibrary: ({ onSelect }: { onSelect: (value: MediaAsset) => void }) => {
    h.choose = onSelect;
    return <p>Fixture media selection</p>;
  },
}));
import { ArticleArtworkPolicy } from "@/components/admin/ArticleArtworkPolicy";

const actorA = "03000000-0000-4000-8000-000000000001";
const actorB = "03000000-0000-4000-8000-000000000002";
const articleA = "03000000-0000-4000-8000-000000000011";
const articleB = "03000000-0000-4000-8000-000000000012";
const asset: MediaAsset = {
  id: "03000000-0000-4000-8000-000000000021",
  sha256: "b".repeat(64),
  path: "library/article-fixture.png",
  mime: "image/png",
  bytes: 16,
  name: "Selected article artwork",
  folder: "fixtures",
  alt: "Fixture override",
  focal_x: 0.5,
  focal_y: 0.5,
  version: 1,
  archived: false,
  publicUrl: "https://cdn.example.test/assets/article-fixture.png",
};
const saved = {
  id: articleA,
  slug: "fixture-article",
  status: "draft",
  manualHeroLock: true,
  mode: "override",
  version: "2026-11-24T00:00:00.000Z",
  storedHero: "https://cdn.example.test/assets/saved-fixture.png",
  displayHero: "https://cdn.example.test/assets/saved-fixture.png",
  manualLock: false,
  source: null,
};
const proposal = {
  after: { mode: "editorial_override", hero: asset.publicUrl },
  request: { id: articleA, expected: saved.version, mode: "editorial_override" },
  token: "fixture-preview-confirmation",
};
const confirmed = {
  ...saved,
  storedHero: asset.publicUrl,
  displayHero: asset.publicUrl,
  version: "2026-11-24T00:01:00.000Z",
  auditRecorded: true,
};
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
function emit(actor: string, epoch: number) {
  h.actor = actor;
  h.epoch = epoch;
  for (const listener of h.listeners) listener();
}
function page(id = articleA) {
  return <ArticleArtworkPolicy id={id} onApplied={h.applied} />;
}
function openDisclosure(container: HTMLElement) {
  const details = container.querySelector("details");
  if (details) details.open = true;
}
function mount(id = articleA) {
  const view = render(page(id));
  openDisclosure(view.container);
  return view;
}
async function readSaved() {
  fireEvent.click(screen.getByRole("button", { name: "Read saved policy" }));
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Preview editorial override" })).toBeEnabled(),
  );
}
async function previewSaved() {
  await readSaved();
  fireEvent.click(screen.getByRole("button", { name: "Preview editorial override" }));
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Apply artwork policy" })).toBeEnabled(),
  );
}
beforeEach(() => {
  h.actor = actorA;
  h.epoch = 0;
  h.confirmed = true;
  h.listeners.clear();
  h.choose = null;
  for (const fn of [h.read, h.preview, h.confirm, h.applied, h.network]) fn.mockReset();
  h.read.mockResolvedValue(saved);
  h.preview.mockResolvedValue(proposal);
  h.confirm.mockResolvedValue(confirmed);
  h.network.mockResolvedValue(new Response("{}", { status: 200 }));
  vi.stubGlobal("fetch", h.network);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Article artwork policy authenticated lifecycle", () => {
  it("applies the verified same-account response with the canonical preview request and token", async () => {
    mount();
    await previewSaved();
    fireEvent.click(screen.getByRole("button", { name: "Apply artwork policy" }));
    expect(await screen.findByText("Artwork policy saved and read back.")).toBeInTheDocument();
    expect(h.read).toHaveBeenCalledWith(expect.objectContaining({ data: { id: articleA } }));
    expect(h.preview).toHaveBeenCalledWith(expect.objectContaining({ data: proposal.request }));
    expect(h.confirm).toHaveBeenCalledWith(
      expect.objectContaining({ data: { request: proposal.request, token: proposal.token } }),
    );
    expect(h.applied).toHaveBeenCalledExactlyOnceWith(asset.publicUrl);
  });

  it("does not publish a late confirmation after the editor unmounts", async () => {
    const pending = deferred<typeof confirmed>();
    h.confirm.mockReturnValueOnce(pending.promise);
    const view = mount();
    await previewSaved();
    fireEvent.click(screen.getByRole("button", { name: "Apply artwork policy" }));
    await waitFor(() => expect(h.confirm).toHaveBeenCalledTimes(1));
    view.unmount();
    await act(async () => pending.resolve(confirmed));
    expect(h.applied).not.toHaveBeenCalled();
  });

  it("does not apply an old article confirmation to a replacement editor", async () => {
    const pending = deferred<typeof confirmed>();
    h.confirm.mockReturnValueOnce(pending.promise);
    const view = mount();
    await previewSaved();
    fireEvent.click(screen.getByRole("button", { name: "Apply artwork policy" }));
    await waitFor(() => expect(h.confirm).toHaveBeenCalledTimes(1));
    view.rerender(page(articleB));
    openDisclosure(view.container);
    await act(async () => pending.resolve(confirmed));
    expect(h.applied).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Read saved policy" })).toBeEnabled();
    expect(screen.queryByText("Artwork policy saved and read back.")).toBeNull();
  });

  it("discards a confirmation from before batched A-B-A account changes", async () => {
    const pending = deferred<typeof confirmed>();
    h.confirm.mockReturnValueOnce(pending.promise);
    const view = mount();
    await previewSaved();
    fireEvent.click(screen.getByRole("button", { name: "Apply artwork policy" }));
    await waitFor(() => expect(h.confirm).toHaveBeenCalledTimes(1));
    act(() => {
      emit(actorB, 1);
      emit(actorA, 2);
    });
    view.rerender(page());
    openDisclosure(view.container);
    await act(async () => pending.resolve(confirmed));
    expect(h.applied).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Apply artwork policy" })).toBeNull();
    expect(screen.getByRole("button", { name: "Read saved policy" })).toBeEnabled();
  });

  it("discards a saved-policy response from a previous account epoch", async () => {
    const pending = deferred<typeof saved>();
    h.read.mockReturnValueOnce(pending.promise);
    const view = mount();
    fireEvent.click(screen.getByRole("button", { name: "Read saved policy" }));
    await waitFor(() => expect(h.read).toHaveBeenCalledTimes(1));
    act(() => {
      emit(actorB, 1);
      emit(actorA, 2);
    });
    view.rerender(page());
    openDisclosure(view.container);
    await act(async () => pending.resolve(saved));
    expect(screen.queryByRole("button", { name: "Preview editorial override" })).toBeNull();
    expect(screen.getByRole("button", { name: "Read saved policy" })).toBeEnabled();
  });

  it("discards a late preview without replacing a new editor's policy", async () => {
    const pending = deferred<typeof proposal>();
    h.preview.mockReturnValueOnce(pending.promise);
    const view = mount();
    await readSaved();
    fireEvent.click(screen.getByRole("button", { name: "Preview editorial override" }));
    await waitFor(() => expect(h.preview).toHaveBeenCalledTimes(1));
    act(() => {
      emit(actorB, 1);
      emit(actorA, 2);
    });
    view.rerender(page());
    openDisclosure(view.container);
    await readSaved();
    await act(async () => pending.resolve(proposal));
    expect(screen.queryByRole("button", { name: "Apply artwork policy" })).toBeNull();
    expect(screen.getByRole("button", { name: "Preview editorial override" })).toBeEnabled();
  });

  it("suppresses an obsolete operation error and leaves the new view usable", async () => {
    const pending = deferred<typeof saved>();
    h.read.mockReturnValueOnce(pending.promise);
    const view = mount();
    fireEvent.click(screen.getByRole("button", { name: "Read saved policy" }));
    await waitFor(() => expect(h.read).toHaveBeenCalledTimes(1));
    act(() => {
      emit(actorB, 1);
      emit(actorA, 2);
    });
    view.rerender(page());
    openDisclosure(view.container);
    await act(async () => pending.reject(new Error("Fixture stale private detail")));
    expect(screen.queryByRole("alert")).toBeNull();
    await readSaved();
    expect(screen.getByRole("button", { name: "Preview editorial override" })).toBeEnabled();
  });

  it("ignores a retained asset callback immediately after an authoritative auth boundary", async () => {
    mount();
    await readSaved();
    fireEvent.click(screen.getByRole("button", { name: "Choose override asset" }));
    expect(h.choose).not.toBeNull();
    const choose = h.choose!;
    act(() => {
      emit(actorB, 1);
      emit(actorA, 2);
    });
    act(() => choose(asset));
    expect(screen.queryByText(asset.name)).toBeNull();
    expect(h.preview).not.toHaveBeenCalled();
    expect(h.applied).not.toHaveBeenCalled();
  });

  it("hides artwork controls for an unconfirmed optimistic account", () => {
    h.confirmed = false;
    const view = mount();
    expect(view.container.querySelector("details")).toBeNull();
    expect(h.read).not.toHaveBeenCalled();
  });

  it("preserves the confirmed saved result and honest audit-warning response", async () => {
    h.confirm.mockResolvedValue({ ...confirmed, auditRecorded: false });
    mount();
    await previewSaved();
    fireEvent.click(screen.getByRole("button", { name: "Apply artwork policy" }));
    expect(
      await screen.findByText(
        "Artwork saved; audit receipt could not be recorded. Contact an administrator.",
      ),
    ).toBeInTheDocument();
    expect(h.applied).toHaveBeenCalledExactlyOnceWith(asset.publicUrl);
    expect(screen.queryByText("Artwork policy saved and read back.")).toBeNull();
  });
  it("blocks delayed confirmation middleware from emitting after the article editor changes", async () => {
    const middleware = deferred<void>();
    h.confirm.mockImplementationOnce(async (options: { fetch?: typeof fetch }) => {
      await middleware.promise;
      await (options.fetch ?? globalThis.fetch)(
        "https://app.example.test/_serverFn/confirm-artwork",
        {
          method: "POST",
          headers: { Authorization: "Bearer fixture-account-session" },
        },
      );
      return confirmed;
    });
    const view = mount();
    await previewSaved();
    fireEvent.click(screen.getByRole("button", { name: "Apply artwork policy" }));
    await waitFor(() => expect(h.confirm).toHaveBeenCalledTimes(1));
    view.rerender(page(articleB));
    openDisclosure(view.container);
    await act(async () => middleware.resolve());
    expect(h.network).not.toHaveBeenCalled();
    expect(h.applied).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Read saved policy" })).toBeEnabled();
  });
});
