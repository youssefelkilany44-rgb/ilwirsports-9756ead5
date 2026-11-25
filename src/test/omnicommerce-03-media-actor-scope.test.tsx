import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { MediaAsset } from "@/lib/store/media-library";

const h = vi.hoisted(() => ({
  actor: "03000000-0000-4000-8000-000000000001",
  epoch: 0,
  confirmed: true,
  token: "fixture-session-a",
  listeners: new Set<() => void>(),
  list: vi.fn(),
  create: vi.fn(),
  finalize: vi.fn(),
  status: vi.fn(),
  cancel: vi.fn(),
  edit: vi.fn(),
  usage: vi.fn(),
  jobs: vi.fn(),
  derive: vi.fn(),
  import: vi.fn(),
  lineage: vi.fn(),
  backfill: vi.fn(),
  select: vi.fn(),
  network: vi.fn(),
}));
function snapshot() {
  const user = { id: h.actor };
  return {
    user,
    session: { user, access_token: h.token },
    authConfirmed: h.confirmed,
    actorRevision: h.epoch,
  };
}
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ ...snapshot(), loading: false }) }));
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
vi.mock("@/lib/store/media-library.functions", () => ({
  listMediaAssetsFn: h.list,
  createMediaUploadFn: h.create,
  finalizeMediaUploadFn: h.finalize,
  mediaUploadStatusFn: h.status,
  cancelMediaUploadFn: h.cancel,
  editMediaAssetFn: h.edit,
  getMediaUsageFn: h.usage,
  listMediaJobsFn: h.jobs,
  createMediaDerivativeFn: h.derive,
  importMediaArtworkFn: h.import,
  getMediaLineageFn: h.lineage,
  backfillMediaReferenceSourceFn: h.backfill,
}));
import { MediaLibrary } from "@/components/admin/MediaLibrary";

const actorA = "03000000-0000-4000-8000-000000000001";
const actorB = "03000000-0000-4000-8000-000000000002";
const jobId = "03000000-0000-4000-8000-000000000003";
const created = { id: jobId, path: actorA + "/" + jobId, token: "fixture-storage-token" };
const asset: MediaAsset = {
  id: "03000000-0000-4000-8000-000000000004",
  sha256: "a".repeat(64),
  path: "library/fixture.png",
  mime: "image/png",
  bytes: 12,
  name: "Recovered artwork",
  folder: "fixtures",
  alt: "Fixture artwork",
  focal_x: 0.5,
  focal_y: 0.5,
  version: 1,
  archived: false,
  publicUrl: "https://storage.example.test/public/fixture.png",
};
const empty = { items: [], nextOffset: null };
const xhrs: FixtureXHR[] = [];
let autoTransfer = true;
class FixtureXHR {
  status = 0;
  timeout = 0;
  aborted = 0;
  method = "";
  url = "";
  headers: Record<string, string> = {};
  upload: {
    onprogress:
      | ((event: { lengthComputable: boolean; loaded: number; total: number }) => void)
      | null;
  } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  ontimeout: (() => void) | null = null;
  onabort: (() => void) | null = null;
  open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }
  setRequestHeader(key: string, value: string) {
    this.headers[key] = value;
  }
  send() {
    xhrs.push(this);
    if (autoTransfer) queueMicrotask(() => this.complete());
  }
  complete() {
    if (this.aborted) return;
    this.status = 200;
    this.onload?.();
  }
  abort() {
    this.aborted++;
    this.onabort?.();
  }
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
function emit(actor: string, epoch: number, token = "fixture-session-" + epoch) {
  h.actor = actor;
  h.epoch = epoch;
  h.token = token;
  for (const listener of h.listeners) listener();
}
function page() {
  return <MediaLibrary onSelect={h.select} />;
}
async function mount() {
  const view = render(page());
  await waitFor(() => expect(screen.getByRole("button", { name: "Apply filters" })).toBeEnabled());
  return view;
}
function chooseFile() {
  fireEvent.click(screen.getByRole("checkbox", { name: /I own or have permission/ }));
  fireEvent.change(screen.getByLabelText(/^Choose file/), {
    target: { files: [new File([new Uint8Array(12)], "fixture.png", { type: "image/png" })] },
  });
}
beforeEach(() => {
  h.actor = actorA;
  h.epoch = 0;
  h.confirmed = true;
  h.token = "fixture-session-a";
  h.listeners.clear();
  xhrs.length = 0;
  autoTransfer = true;
  for (const fn of [
    h.list,
    h.create,
    h.finalize,
    h.status,
    h.cancel,
    h.edit,
    h.usage,
    h.jobs,
    h.derive,
    h.import,
    h.lineage,
    h.backfill,
    h.select,
    h.network,
  ])
    fn.mockReset();
  h.list.mockResolvedValue(empty);
  h.jobs.mockResolvedValue(empty);
  h.create.mockResolvedValue(created);
  h.finalize.mockResolvedValue({ asset });
  h.status.mockResolvedValue({ state: "ready", asset });
  h.cancel.mockResolvedValue({});
  h.edit.mockResolvedValue(asset);
  h.import.mockResolvedValue({ asset });
  h.derive.mockResolvedValue({ asset, width: 1200, height: 630 });
  vi.stubEnv("VITE_SUPABASE_URL", "https://storage.example.test");
  vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "fixture-public-key");
  vi.stubGlobal("XMLHttpRequest", FixtureXHR);
  h.network.mockResolvedValue(new Response("{}", { status: 200 }));
  vi.stubGlobal("fetch", h.network);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("Media Library authenticated lifecycle", () => {
  it("does not start a transfer or finalize after a pending create outlives its view", async () => {
    const pending = deferred<typeof created>();
    h.create.mockReturnValueOnce(pending.promise);
    const view = await mount();
    chooseFile();
    await waitFor(() => expect(h.create).toHaveBeenCalledTimes(1));
    view.unmount();
    await act(async () => pending.resolve(created));
    expect(xhrs).toHaveLength(0);
    expect(h.finalize).not.toHaveBeenCalled();
    expect(h.cancel).not.toHaveBeenCalled();
  });

  it("fences a pending create across batched A-B-A even when React only sees A again", async () => {
    const pending = deferred<typeof created>();
    h.create.mockReturnValueOnce(pending.promise);
    const view = await mount();
    chooseFile();
    await waitFor(() => expect(h.create).toHaveBeenCalledTimes(1));
    act(() => {
      emit(actorB, 1);
      emit(actorA, 2);
    });
    view.rerender(page());
    await act(async () => pending.resolve(created));
    expect(xhrs).toHaveLength(0);
    expect(h.finalize).not.toHaveBeenCalled();
    expect(h.cancel).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Apply filters" })).toBeEnabled(),
    );
  });

  it("discards an older asset page after an authoritative A-B-A revision", async () => {
    const pending = deferred<{ items: MediaAsset[]; nextOffset: null }>();
    h.list
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValue({ items: [asset], nextOffset: null });
    const view = render(page());
    await waitFor(() => expect(h.list).toHaveBeenCalledTimes(1));
    act(() => {
      emit(actorB, 1);
      emit(actorA, 2);
    });
    view.rerender(page());
    await act(async () =>
      pending.resolve({ items: [{ ...asset, name: "Old private draft name" }], nextOffset: null }),
    );
    expect(screen.queryByText("Old private draft name")).toBeNull();
    expect(await screen.findByText("Recovered artwork")).toBeInTheDocument();
  });

  it("ignores an old operation error after returning to the same account in a new epoch", async () => {
    const pending = deferred<typeof empty>();
    h.list.mockReturnValueOnce(pending.promise);
    const view = render(page());
    await waitFor(() => expect(h.list).toHaveBeenCalledTimes(1));
    act(() => {
      emit(actorB, 1);
      emit(actorA, 2);
    });
    view.rerender(page());
    await act(async () => pending.reject(new Error("Old actor private failure")));
    expect(screen.queryByRole("alert")).toBeNull();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Apply filters" })).toBeEnabled(),
    );
  });

  it("aborts only its active transfer immediately on auth invalidation and preserves durable recovery", async () => {
    autoTransfer = false;
    const view = await mount();
    chooseFile();
    await waitFor(() => expect(xhrs).toHaveLength(1));
    const oldTransfer = xhrs[0];
    act(() => emit(actorB, 1));
    expect(oldTransfer.aborted).toBe(1);
    expect(h.cancel).not.toHaveBeenCalled();
    expect(h.finalize).not.toHaveBeenCalled();
    view.rerender(page());
    h.jobs.mockImplementation(async () => ({
      items:
        h.actor === actorA
          ? [
              {
                id: jobId,
                name: "Interrupted upload",
                state: "pending",
                origin_kind: "upload",
                attempts: 0,
                failure: null,
              },
            ]
          : [],
      nextOffset: null,
    }));
    act(() => emit(actorA, 2));
    view.rerender(page());
    fireEvent.click(await screen.findByRole("button", { name: "Inspect job" }));
    expect(await screen.findByDisplayValue("Recovered artwork")).toBeInTheDocument();
    expect(h.status).toHaveBeenCalledWith(expect.objectContaining({ data: { id: jobId } }));
    expect(h.create).toHaveBeenCalledTimes(1);
    expect(h.cancel).not.toHaveBeenCalled();
    expect(xhrs).toHaveLength(1);
  });

  it("uses the current same-actor token after a refresh while create is pending", async () => {
    const pending = deferred<typeof created>();
    h.create.mockReturnValueOnce(pending.promise);
    const view = await mount();
    chooseFile();
    await waitFor(() => expect(h.create).toHaveBeenCalledTimes(1));
    act(() => emit(actorA, 0, "fixture-refreshed-session"));
    view.rerender(page());
    await act(async () => pending.resolve(created));
    await waitFor(() => expect(xhrs).toHaveLength(1));
    expect(xhrs[0].headers.Authorization).toBe("Bearer fixture-refreshed-session");
    await waitFor(() =>
      expect(h.finalize).toHaveBeenCalledWith(expect.objectContaining({ data: { id: jobId } })),
    );
    expect(await screen.findByDisplayValue("Recovered artwork")).toBeInTheDocument();
  });

  it("never starts media reads from an unconfirmed optimistic account", () => {
    h.confirmed = false;
    render(page());
    expect(screen.queryByRole("heading", { name: "Media library" })).toBeNull();
    expect(h.list).not.toHaveBeenCalled();
    expect(h.jobs).not.toHaveBeenCalled();
  });

  it("does not publish a stale selected-file callback during an auth boundary", async () => {
    h.list.mockResolvedValue({ items: [asset], nextOffset: null });
    await mount();
    fireEvent.click(screen.getByRole("button", { name: /Recovered artwork/ }));
    const select = screen.getByRole("button", { name: "Use selected file" });
    act(() => {
      emit(actorB, 1);
      emit(actorA, 2);
    });
    fireEvent.click(select);
    expect(h.select).not.toHaveBeenCalled();
  });

  it("does not accept a late import result or perform its follow-up reads in another lifecycle", async () => {
    const pending = deferred<{ asset: MediaAsset }>();
    h.import.mockReturnValueOnce(pending.promise);
    const view = await mount();
    fireEvent.click(screen.getByRole("checkbox", { name: /I own or have permission/ }));
    fireEvent.change(screen.getByLabelText("Import existing ILWIR artwork URL"), {
      target: { value: "https://ilwirsports.app/store/fixture.png" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Import artwork" }));
    await waitFor(() => expect(h.import).toHaveBeenCalledTimes(1));
    act(() => {
      emit(actorB, 1);
      emit(actorA, 2);
    });
    view.rerender(page());
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Apply filters" })).toBeEnabled(),
    );
    const reads = h.list.mock.calls.length;
    await act(async () => pending.resolve({ asset }));
    expect(screen.queryByDisplayValue("Recovered artwork")).toBeNull();
    expect(h.list).toHaveBeenCalledTimes(reads);
    expect(h.cancel).not.toHaveBeenCalled();
  });

  it("keeps interrupted same-actor uploads recoverable through the existing status action", async () => {
    autoTransfer = false;
    await mount();
    chooseFile();
    await waitFor(() => expect(xhrs).toHaveLength(1));
    fireEvent.click(screen.getByRole("button", { name: "Stop transfer" }));
    await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("button", { name: "Check status" }));
    expect(await screen.findByDisplayValue("Recovered artwork")).toBeInTheDocument();
    expect(h.status).toHaveBeenCalledWith(expect.objectContaining({ data: { id: jobId } }));
    expect(h.create).toHaveBeenCalledTimes(1);
    expect(h.cancel).not.toHaveBeenCalled();
  });

  it("isolates StrictMode's replaced effect lifetime without leaving the current view locked", async () => {
    const pending = deferred<{ items: MediaAsset[]; nextOffset: null }>();
    h.list
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValue({ items: [asset], nextOffset: null });
    // The global locale fixture wraps ui; root StrictMode is required for initial effect replay.
    render(page(), { reactStrictMode: true });
    expect(h.list).toHaveBeenCalledTimes(2);
    expect(await screen.findByText("Recovered artwork")).toBeInTheDocument();
    await act(async () =>
      pending.resolve({
        items: [{ ...asset, name: "Old strict effect result" }],
        nextOffset: null,
      }),
    );
    expect(screen.queryByText("Old strict effect result")).toBeNull();
    expect(h.jobs).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Apply filters" })).toBeEnabled();
  });
  it.each([
    ["a different account", false],
    ["batched A-B-A", true],
  ])("blocks delayed authentication middleware from emitting under %s", async (_label, backToA) => {
    const middleware = deferred<void>();
    h.create.mockImplementationOnce(async (options: { fetch?: typeof fetch }) => {
      await middleware.promise;
      await (options.fetch ?? globalThis.fetch)("https://app.example.test/_serverFn/create-media", {
        method: "POST",
        headers: { Authorization: "Bearer " + h.token },
      });
      return created;
    });
    const view = await mount();
    chooseFile();
    await waitFor(() => expect(h.create).toHaveBeenCalledTimes(1));
    act(() => {
      emit(actorB, 1);
      if (backToA) emit(actorA, 2);
    });
    view.rerender(page());
    await act(async () => middleware.resolve());
    expect(h.network).not.toHaveBeenCalled();
    expect(xhrs).toHaveLength(0);
    expect(h.finalize).not.toHaveBeenCalled();
    expect(h.cancel).not.toHaveBeenCalled();
  });

  it("rejects a stale emitted Bearer after a same-account token refresh", async () => {
    const middleware = deferred<void>();
    h.create.mockImplementationOnce(async (options: { fetch?: typeof fetch }) => {
      const oldToken = h.token;
      await middleware.promise;
      await (options.fetch ?? globalThis.fetch)("https://app.example.test/_serverFn/create-media", {
        method: "POST",
        headers: { Authorization: "Bearer " + oldToken },
      });
      return created;
    });
    const view = await mount();
    chooseFile();
    await waitFor(() => expect(h.create).toHaveBeenCalledTimes(1));
    act(() => emit(actorA, 0, "fixture-refreshed-session"));
    view.rerender(page());
    await act(async () => middleware.resolve());
    expect(h.network).not.toHaveBeenCalled();
    expect(xhrs).toHaveLength(0);
    expect(h.finalize).not.toHaveBeenCalled();
    expect(h.cancel).not.toHaveBeenCalled();
  });

  it("allows a delayed request using the refreshed token for the same confirmed account", async () => {
    const middleware = deferred<void>();
    h.create.mockImplementationOnce(async (options: { fetch?: typeof fetch }) => {
      await middleware.promise;
      await (options.fetch ?? globalThis.fetch)("https://app.example.test/_serverFn/create-media", {
        method: "POST",
        headers: { Authorization: "Bearer " + h.token },
      });
      return created;
    });
    const view = await mount();
    chooseFile();
    await waitFor(() => expect(h.create).toHaveBeenCalledTimes(1));
    act(() => emit(actorA, 0, "fixture-refreshed-session"));
    view.rerender(page());
    await act(async () => middleware.resolve());
    expect(h.network).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(h.finalize).toHaveBeenCalledTimes(1));
    expect(xhrs).toHaveLength(1);
    expect(xhrs[0].headers.Authorization).toBe("Bearer fixture-refreshed-session");
    expect(await screen.findByDisplayValue("Recovered artwork")).toBeInTheDocument();
  });
});
