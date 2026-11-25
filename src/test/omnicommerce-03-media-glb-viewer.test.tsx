// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useLayoutEffect } from "react";
const runtime = vi.hoisted(() => ({ mount: vi.fn(), loaded: vi.fn() }));
vi.mock("@/lib/store/media-glb-viewer.client", () => {
  runtime.loaded();
  return { mountStaticGlb: runtime.mount };
});
import { StaticGlbViewer } from "@/components/media/StaticGlbViewer";
import type { GlbViewerHandle } from "@/lib/store/media-glb-viewer.client";

const inspection = {
  profile: "ilwir-glb-static-v1",
  sha256: "a".repeat(64),
  mime: "model/gltf-binary",
  bytes: 512,
  summary: {
    policyVersion: 1,
    nodeCount: 1,
    meshCount: 1,
    primitiveCount: 1,
    vertexCount: 3,
    triangleCount: 1,
    materialCount: 0,
    textureCount: 0,
    texturePixels: 0,
    geometryBytes: 120,
    worldBounds: { min: [0, 0, 0], max: [1, 1, 0] },
  },
};
const asset = {
  publicUrl:
    "https://project.supabase.co/storage/v1/object/public/store-assets/library/" +
    "a".repeat(64) +
    ".glb",
  sha256: "a".repeat(64),
  bytes: 512,
  inspection,
  name: "Test triangle",
};
const handle = () => ({ dispose: vi.fn(), rotate: vi.fn(), zoom: vi.fn(), reset: vi.fn() });
function deferred() {
  let resolve!: (value: GlbViewerHandle) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<GlbViewerHandle>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
beforeEach(() => {
  vi.resetModules();
  runtime.loaded.mockClear();
  runtime.mount.mockReset();
  runtime.mount.mockResolvedValue(handle());
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("explicit model preview controls and request lifetime", () => {
  it("keeps the reserved placeholder and does not mount a renderer before a click", () => {
    render(<StaticGlbViewer asset={asset} scopeKey="actor:1" />);
    expect(screen.getByRole("button", { name: "Open 3D preview" })).toBeTruthy();
    expect(screen.getByText("3D model")).toBeTruthy();
    expect(runtime.mount).not.toHaveBeenCalled();
  });

  it.each([null, undefined, { ...inspection, sha256: "b".repeat(64) }])(
    "rejects missing or invalid verification before loading Three or fetching a model",
    async (invalidReceipt) => {
      const network = vi.fn();
      vi.stubGlobal("fetch", network);
      render(
        <StaticGlbViewer asset={{ ...asset, inspection: invalidReceipt }} scopeKey="actor:1" />,
      );
      expect(screen.queryByRole("alert")).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Open 3D preview" }));
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "This model’s verified file details are missing or invalid. Reload the media library before retrying.",
      );
      expect(runtime.loaded).not.toHaveBeenCalled();
      expect(runtime.mount).not.toHaveBeenCalled();
      expect(network).not.toHaveBeenCalled();
      expect(screen.getByRole("button", { name: "Retry 3D preview" })).toBeTruthy();
    },
  );

  it("provides working keyboard-operable rotate/zoom/reset controls and restores focus on close", async () => {
    const instance = handle();
    runtime.mount.mockResolvedValue(instance);
    render(<StaticGlbViewer asset={asset} scopeKey="actor:1" />);
    fireEvent.click(screen.getByRole("button", { name: "Open 3D preview" }));
    await screen.findByRole("group", { name: "3D preview controls" });
    expect(runtime.loaded).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Rotate model left" }));
    for (const name of [
      "Rotate model left",
      "Rotate model right",
      "Rotate model up",
      "Rotate model down",
    ]) {
      fireEvent.click(screen.getByRole("button", { name }));
    }
    expect(instance.rotate.mock.calls).toEqual([
      [-Math.PI / 8, 0],
      [Math.PI / 8, 0],
      [0, -Math.PI / 12],
      [0, Math.PI / 12],
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Zoom in on model" }));
    fireEvent.click(screen.getByRole("button", { name: "Zoom out from model" }));
    expect(instance.zoom.mock.calls).toEqual([[0.8], [1.25]]);
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect(instance.reset).toHaveBeenCalledTimes(1);
    const signal = runtime.mount.mock.calls[0][2].signal as AbortSignal;
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(instance.dispose).toHaveBeenCalledTimes(1);
    expect(signal.aborted).toBe(true);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Open 3D preview" }));
  });

  it("cancels loading and disposes a renderer that resolves after cancellation", async () => {
    const pending = deferred(),
      late = handle();
    runtime.mount.mockReturnValue(pending.promise);
    render(<StaticGlbViewer asset={asset} scopeKey="actor:1" />);
    fireEvent.click(screen.getByRole("button", { name: "Open 3D preview" }));
    await waitFor(() => expect(runtime.mount).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "Cancel preview" }));
    await act(async () => {
      pending.resolve(late);
    });
    expect(late.dispose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("group", { name: "3D preview controls" })).toBeNull();
  });

  it("fences late success across an A-B-A asset sequence", async () => {
    const first = deferred(),
      late = handle(),
      latest = handle();
    runtime.mount.mockReturnValueOnce(first.promise).mockResolvedValueOnce(latest);
    const view = render(<StaticGlbViewer asset={asset} scopeKey="actor:1" />);
    fireEvent.click(screen.getByRole("button", { name: "Open 3D preview" }));
    await waitFor(() => expect(runtime.mount).toHaveBeenCalledTimes(1));
    const previous = runtime.mount.mock.calls[0][2].signal as AbortSignal;
    view.rerender(
      <StaticGlbViewer
        asset={{
          ...asset,
          sha256: "b".repeat(64),
          publicUrl: asset.publicUrl.replace(/a{64}/, "b".repeat(64)),
        }}
        scopeKey="actor:1"
      />,
    );
    view.rerender(<StaticGlbViewer asset={asset} scopeKey="actor:1" />);
    fireEvent.click(screen.getByRole("button", { name: "Open 3D preview" }));
    await screen.findByRole("group", { name: "3D preview controls" });
    await act(async () => {
      first.resolve(late);
    });
    expect(previous.aborted).toBe(true);
    expect(late.dispose).toHaveBeenCalledTimes(1);
    expect(latest.dispose).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("aborts the old actor's viewer before the next surface's layout effects run", async () => {
    const observed: boolean[] = [];
    const previous: { signal?: AbortSignal } = {};
    function Surface({ scope }: { scope: string }) {
      useLayoutEffect(() => {
        if (scope === "actor:2") observed.push(previous.signal?.aborted ?? false);
      }, [scope]);
      return <StaticGlbViewer asset={asset} scopeKey={scope} />;
    }
    const view = render(<Surface scope="actor:1" />);
    fireEvent.click(screen.getByRole("button", { name: "Open 3D preview" }));
    await screen.findByRole("group", { name: "3D preview controls" });
    previous.signal = runtime.mount.mock.calls[0][2].signal as AbortSignal;
    view.rerender(<Surface scope="actor:2" />);
    expect(observed).toEqual([true]);
    expect(screen.getByRole("button", { name: "Open 3D preview" })).toBeTruthy();
  });

  it("fences old failure callbacks and promises after the actor epoch changes", async () => {
    const first = deferred();
    runtime.mount.mockReturnValueOnce(first.promise);
    const view = render(<StaticGlbViewer asset={asset} scopeKey="actor:1" />);
    fireEvent.click(screen.getByRole("button", { name: "Open 3D preview" }));
    await waitFor(() => expect(runtime.mount).toHaveBeenCalledTimes(1));
    const failure = runtime.mount.mock.calls[0][2].onFailure as () => void;
    view.rerender(<StaticGlbViewer asset={asset} scopeKey="actor:2" />);
    await act(async () => {
      failure();
      first.reject(new Error("stale private context"));
    });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("button", { name: "Open 3D preview" })).toBeTruthy();
  });

  it("disposes an active viewer on unmount and ignores later context-loss callbacks", async () => {
    const instance = handle();
    runtime.mount.mockResolvedValue(instance);
    const view = render(<StaticGlbViewer asset={asset} scopeKey="actor:1" />);
    fireEvent.click(screen.getByRole("button", { name: "Open 3D preview" }));
    await screen.findByRole("group", { name: "3D preview controls" });
    const { signal, onFailure } = runtime.mount.mock.calls[0][2];
    view.unmount();
    expect(instance.dispose).toHaveBeenCalledTimes(1);
    expect(signal.aborted).toBe(true);
    expect(() => onFailure()).not.toThrow();
  });

  it("shows a recoverable generic error for the current failure without exposing loader internals", async () => {
    runtime.mount.mockRejectedValueOnce(new Error("private texture internals"));
    render(<StaticGlbViewer asset={asset} scopeKey="actor:1" />);
    fireEvent.click(screen.getByRole("button", { name: "Open 3D preview" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The 3D preview is unavailable");
    expect(screen.queryByText(/private texture internals/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retry 3D preview" }));
    await screen.findByRole("group", { name: "3D preview controls" });
  });

  it("bounds startup, aborts a timed-out renderer and cleans its timer", async () => {
    vi.useFakeTimers();
    const pending = deferred(),
      late = handle();
    runtime.mount.mockReturnValue(pending.promise);
    render(<StaticGlbViewer asset={asset} scopeKey="actor:1" />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Open 3D preview" }));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_000);
    });
    expect(screen.getByRole("alert")).toHaveTextContent("unavailable");
    expect(runtime.mount.mock.calls[0][2].signal.aborted).toBe(true);
    await act(async () => {
      pending.resolve(late);
    });
    expect(late.dispose).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});
