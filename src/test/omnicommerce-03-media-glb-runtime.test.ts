// @vitest-environment happy-dom
// Real GLTFLoader/OrbitControls, simulated WebGL and ImageBitmap ownership.
// This suite does not certify GPU rendering, pixel appearance or device resource use.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { waitFor } from "@testing-library/react";
type RendererDouble = {
  render: ReturnType<typeof vi.fn>;
  dispose: ReturnType<typeof vi.fn>;
  forceContextLoss: ReturnType<typeof vi.fn>;
  setPixelRatio: ReturnType<typeof vi.fn>;
  setSize: ReturnType<typeof vi.fn>;
  renderLists: { dispose: ReturnType<typeof vi.fn> };
};
const state = vi.hoisted(() => ({
  read: vi.fn(),
  renderers: [] as RendererDouble[],
}));
vi.mock("@/lib/store/media-glb-fetch", () => ({ fetchInspectedGlb: state.read }));
vi.mock("three", async (load) => {
  const actual = await load<typeof import("three")>();
  class Renderer {
    render = vi.fn();
    dispose = vi.fn();
    forceContextLoss = vi.fn();
    setPixelRatio = vi.fn();
    setSize = vi.fn();
    renderLists = { dispose: vi.fn() };
    constructor() {
      state.renderers.push(this);
    }
  }
  return { ...actual, WebGLRenderer: Renderer };
});
import { BufferGeometry, Material, Mesh, PerspectiveCamera, Scene, Texture } from "three";
import { mountStaticGlb } from "@/lib/store/media-glb-viewer.client";
import { inspectStaticGlb } from "@/lib/store/media-glb";
import {
  addImage,
  headerOnlyPng,
  packGlb,
  triangleFixture,
  type GlbFixture,
} from "./fixtures/media-glb";

const asset = {
  publicUrl: "https://project.supabase.co/model.glb",
  sha256: "a".repeat(64),
  bytes: 512,
  inspection: null,
  name: "Fixture triangle",
};
const frames = new Map<number, FrameRequestCallback>();
const observers: { disconnect: ReturnType<typeof vi.fn> }[] = [];
let frameNumber = 0;
function source(fixture: GlbFixture = triangleFixture()) {
  const bytes = packGlb(fixture.json, fixture.binary);
  return { bytes, inspection: inspectStaticGlb(bytes) };
}
function host(width = 375, height = 281) {
  const node = document.createElement("div");
  vi.spyOn(node, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, width, height));
  document.body.append(node);
  return node;
}
function options(signal: AbortSignal = new AbortController().signal) {
  return {
    base: "https://project.supabase.co",
    signal,
    labelledBy: "model-label",
    onFailure: vi.fn(),
  };
}
function flushFrame() {
  const pending = [...frames.values()];
  frames.clear();
  pending.forEach((callback) => callback(1));
}
beforeEach(() => {
  state.read.mockReset().mockResolvedValue(source());
  state.renderers.length = 0;
  frames.clear();
  observers.length = 0;
  frameNumber = 0;
  vi.stubGlobal("WebGL2RenderingContext", class {});
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    frames.set(++frameNumber, callback);
    return frameNumber;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => {
    frames.delete(id);
  });
  vi.stubGlobal(
    "ResizeObserver",
    class {
      disconnect = vi.fn();
      observe = vi.fn();
      unobserve = vi.fn();
      constructor() {
        observers.push(this);
      }
    },
  );
});
afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("static loader resource ownership with simulated WebGL", () => {
  it("parses the real GLB triangle, draws on demand and stays idle between interactions", async () => {
    const node = host();
    const handle = await mountStaticGlb(node, asset, options());
    expect(state.renderers).toHaveLength(1);
    const renderer = state.renderers[0];
    expect(renderer.render).not.toHaveBeenCalled();
    expect(frames.size).toBe(1);
    flushFrame();
    const [scene, camera] = renderer.render.mock.calls[0] as [Scene, PerspectiveCamera];
    const mesh = scene.getObjectByProperty("isMesh", true);
    expect(mesh).toBeInstanceOf(Mesh);
    expect((mesh as Mesh).geometry.getAttribute("position").count).toBe(3);
    expect((mesh as Mesh).geometry.index?.count).toBe(3);
    expect(camera.aspect).toBeCloseTo(375 / 281);
    expect(frames.size).toBe(0);
    expect(node.querySelector("canvas")?.getAttribute("aria-labelledby")).toBe("model-label");
    handle.dispose();
  });

  it("uses real camera controls, clamps zoom and restores the initial view", async () => {
    const handle = await mountStaticGlb(host(), asset, options());
    flushFrame();
    const renderer = state.renderers[0];
    const camera = renderer.render.mock.calls[0][1] as PerspectiveCamera;
    const initial = camera.position.clone();
    handle.rotate(0.5, 0.2);
    expect(camera.position.equals(initial)).toBe(false);
    handle.zoom(0.00001);
    expect(camera.position.length()).toBeCloseTo(1.25);
    handle.zoom(10000);
    expect(camera.position.length()).toBeCloseTo(12);
    handle.reset();
    expect(camera.position.distanceTo(initial)).toBeLessThan(1e-8);
    expect(frames.size).toBe(1);
    handle.dispose();
  });

  it("caps drawing pixels even when the containing surface is very large", async () => {
    const handle = await mountStaticGlb(host(4000, 3000), asset, options());
    const renderer = state.renderers[0];
    const ratio = renderer.setPixelRatio.mock.calls.at(-1)![0] as number;
    const [width, height] = renderer.setSize.mock.calls.at(-1)! as [number, number, boolean];
    expect(width).toBeLessThanOrEqual(2048);
    expect(height).toBeLessThanOrEqual(2048);
    expect(ratio).toBeLessThanOrEqual(1.5);
    expect(width * height * ratio * ratio).toBeLessThanOrEqual(1_000_001);
    handle.dispose();
  });

  it("releases geometry, materials, controls, observer, frame and context exactly once", async () => {
    const geometry = vi.spyOn(BufferGeometry.prototype, "dispose");
    const material = vi.spyOn(Material.prototype, "dispose");
    const node = host();
    const handle = await mountStaticGlb(node, asset, options());
    const renderer = state.renderers[0];
    handle.dispose();
    handle.dispose();
    handle.rotate(1, 1);
    handle.zoom(2);
    expect(geometry).toHaveBeenCalledTimes(1);
    expect(material).toHaveBeenCalledTimes(1);
    expect(renderer.dispose).toHaveBeenCalledTimes(1);
    expect(renderer.forceContextLoss).toHaveBeenCalledTimes(1);
    expect(renderer.renderLists.dispose).toHaveBeenCalledTimes(1);
    expect(observers[0].disconnect).toHaveBeenCalledTimes(1);
    expect(frames.size).toBe(0);
    expect(node.querySelector("canvas")).toBeNull();
  });

  it("does not allocate a renderer when a cancelled byte read resolves late", async () => {
    let resolve!: (value: ReturnType<typeof source>) => void;
    state.read.mockReturnValue(
      new Promise<ReturnType<typeof source>>((done) => {
        resolve = done;
      }),
    );
    const control = new AbortController();
    const pending = mountStaticGlb(host(), asset, options(control.signal));
    const rejected = expect(pending).rejects.toMatchObject({ name: "AbortError" });
    control.abort();
    resolve(source());
    await rejected;
    expect(state.renderers).toHaveLength(0);
  });

  it("closes an ImageBitmap that resolves after cancellation", async () => {
    const fixture = triangleFixture({ uvs: true });
    addImage(fixture, headerOnlyPng());
    state.read.mockResolvedValue(source(fixture));
    let resolve!: (bitmap: ImageBitmap) => void;
    const bitmap = { width: 2, height: 2, close: vi.fn() } as ImageBitmap;
    const decode = vi.fn().mockReturnValue(
      new Promise<ImageBitmap>((done) => {
        resolve = done;
      }),
    );
    vi.stubGlobal("createImageBitmap", decode);
    const control = new AbortController();
    const pending = mountStaticGlb(host(), asset, options(control.signal));
    const rejected = expect(pending).rejects.toMatchObject({ name: "AbortError" });
    await waitFor(() => expect(decode).toHaveBeenCalledTimes(1));
    control.abort();
    resolve(bitmap);
    await rejected;
    expect(bitmap.close).toHaveBeenCalledTimes(1);
    expect(state.renderers).toHaveLength(0);
  });

  it("owns decoded bitmaps and textures without creating any object URL", async () => {
    const fixture = triangleFixture({ uvs: true });
    addImage(fixture, headerOnlyPng());
    state.read.mockResolvedValue(source(fixture));
    const bitmap = { width: 2, height: 2, close: vi.fn() } as ImageBitmap;
    vi.stubGlobal("createImageBitmap", vi.fn().mockResolvedValue(bitmap));
    const texture = vi.spyOn(Texture.prototype, "dispose");
    const ActualURL = URL;
    const url = vi.fn(() => "blob:unexpected");
    vi.stubGlobal(
      "URL",
      class extends ActualURL {
        static createObjectURL = url;
      },
    );
    const handle = await mountStaticGlb(host(), asset, options());
    handle.dispose();
    expect(texture).toHaveBeenCalledTimes(1);
    expect(bitmap.close).toHaveBeenCalledTimes(1);
    expect(url).not.toHaveBeenCalled();
  });

  // Decoder-boundary coverage only: these bitmaps simulate encoded and
  // EXIF-transposed dimensions; no browser image-decoder or orientation proof.
  it.each([
    [4, 3],
    [3, 4],
  ])(
    "accepts a verified non-square texture decoded as %i by %i without changing its pixel charge",
    async (width, height) => {
      const fixture = triangleFixture({ uvs: true });
      addImage(fixture, headerOnlyPng(4, 3));
      const verified = source(fixture);
      expect(verified.inspection.headerTexturePixels).toBe(12);
      state.read.mockResolvedValue(verified);
      const bitmap = { width, height, close: vi.fn() } as ImageBitmap;
      vi.stubGlobal("createImageBitmap", vi.fn().mockResolvedValue(bitmap));
      const node = host();
      const handle = await mountStaticGlb(node, asset, options());
      expect(state.renderers).toHaveLength(1);
      expect(node.querySelector("canvas")).not.toBeNull();
      expect(verified.inspection.headerTexturePixels).toBe(12);
      handle.dispose();
      expect(bitmap.close).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    [4, 4],
    [2, 6],
  ])(
    "refuses a %i by %i decoder result that is neither the encoded shape nor its transpose",
    async (width, height) => {
      const fixture = triangleFixture({ uvs: true });
      addImage(fixture, headerOnlyPng(4, 3));
      state.read.mockResolvedValue(source(fixture));
      const bitmap = { width, height, close: vi.fn() } as ImageBitmap;
      vi.stubGlobal("createImageBitmap", vi.fn().mockResolvedValue(bitmap));
      await expect(mountStaticGlb(host(), asset, options())).rejects.toThrow(/dimensions changed/);
      expect(bitmap.close).toHaveBeenCalledTimes(1);
      expect(state.renderers).toHaveLength(0);
    },
  );

  it("decodes multiple referenced images sequentially and closes each on cleanup", async () => {
    const fixture = triangleFixture({ uvs: true });
    addImage(fixture, headerOnlyPng());
    addImage(fixture, headerOnlyPng());
    fixture.json.materials = [
      { pbrMetallicRoughness: { baseColorTexture: { index: 0 } } },
      { pbrMetallicRoughness: { baseColorTexture: { index: 1 } } },
    ];
    const primitive = fixture.json.meshes[0].primitives[0];
    primitive.material = 0;
    fixture.json.meshes[0].primitives.push({ ...primitive, material: 1 });
    state.read.mockResolvedValue(source(fixture));
    let resolve!: (bitmap: ImageBitmap) => void;
    const one = { width: 2, height: 2, close: vi.fn() } as ImageBitmap;
    const two = { width: 2, height: 2, close: vi.fn() } as ImageBitmap;
    const decode = vi
      .fn()
      .mockReturnValueOnce(
        new Promise<ImageBitmap>((done) => {
          resolve = done;
        }),
      )
      .mockResolvedValueOnce(two);
    vi.stubGlobal("createImageBitmap", decode);
    const pending = mountStaticGlb(host(), asset, options());
    await waitFor(() => expect(decode).toHaveBeenCalledTimes(1));
    resolve(one);
    const handle = await pending;
    expect(decode).toHaveBeenCalledTimes(2);
    handle.dispose();
    expect(one.close).toHaveBeenCalledTimes(1);
    expect(two.close).toHaveBeenCalledTimes(1);
  });

  it("denies loader URL requests even if an upstream inspection contract is broken", async () => {
    const valid = source();
    const fixture = triangleFixture();
    fixture.json.buffers[0].uri = "https://untrusted.example/private.bin";
    state.read.mockResolvedValue({ ...valid, bytes: packGlb(fixture.json, fixture.binary) });
    const external = vi.fn();
    vi.stubGlobal("fetch", external);
    await expect(mountStaticGlb(host(), asset, options())).rejects.toThrow(
      /External model resources/,
    );
    expect(external).not.toHaveBeenCalled();
    expect(state.renderers).toHaveLength(0);
  });

  it("turns context loss into one recoverable failure and disposes the active context", async () => {
    const node = host();
    const settings = options();
    const handle = await mountStaticGlb(node, asset, settings);
    const canvas = node.querySelector("canvas")!;
    canvas.dispatchEvent(new Event("webglcontextlost", { cancelable: true }));
    canvas.dispatchEvent(new Event("webglcontextlost", { cancelable: true }));
    expect(settings.onFailure).toHaveBeenCalledTimes(1);
    expect(state.renderers[0].dispose).toHaveBeenCalledTimes(1);
    expect(frames.size).toBe(0);
    handle.dispose();
  });
});
