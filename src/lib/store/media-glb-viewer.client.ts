import {
  ACESFilmicToneMapping,
  AmbientLight,
  Box3,
  BufferGeometry,
  ClampToEdgeWrapping,
  DirectionalLight,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  LinearMipmapNearestFilter,
  LoadingManager,
  Material,
  Mesh,
  MirroredRepeatWrapping,
  NearestFilter,
  NearestMipmapLinearFilter,
  NearestMipmapNearestFilter,
  Object3D,
  PerspectiveCamera,
  RepeatWrapping,
  Scene,
  Spherical,
  SRGBColorSpace,
  Texture,
  Vector3,
  WebGLRenderer,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { fetchInspectedGlb, type GlbViewerAsset } from "./media-glb-fetch";

export type GlbViewerHandle = {
  dispose: () => void;
  rotate: (horizontal: number, vertical: number) => void;
  zoom: (factor: number) => void;
  reset: () => void;
};
type TexturePlan = {
  textures?: { source: number; sampler?: number }[];
  samplers?: { magFilter?: number; minFilter?: number; wrapS?: number; wrapT?: number }[];
};
const abortError = () => new DOMException("Model preview cancelled.", "AbortError");
const filters = new Map<number, Texture["minFilter"]>([
  [9728, NearestFilter],
  [9729, LinearFilter],
  [9984, NearestMipmapNearestFilter],
  [9985, LinearMipmapNearestFilter],
  [9986, NearestMipmapLinearFilter],
  [9987, LinearMipmapLinearFilter],
]);
const wraps = new Map<number, Texture["wrapS"]>([
  [33071, ClampToEdgeWrapping],
  [33648, MirroredRepeatWrapping],
  [10497, RepeatWrapping],
]);

/** Loaded only after a user requests a preview. No global cache, animation loop or external resources. */
export async function mountStaticGlb(
  host: HTMLElement,
  asset: GlbViewerAsset,
  options: {
    base: string;
    signal: AbortSignal;
    labelledBy: string;
    onFailure: () => void;
  },
): Promise<GlbViewerHandle> {
  let disposed = false;
  let renderer: WebGLRenderer | undefined;
  let controls: OrbitControls | undefined;
  let model: Group | undefined;
  let observer: ResizeObserver | undefined;
  let frame: number | null = null;
  let loaded = false;
  let camera: PerspectiveCamera | undefined;
  let scene: Scene | undefined;
  let resetPosition: Vector3 | undefined;
  const canvas = document.createElement("canvas");
  canvas.className = "h-full w-full touch-none";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-labelledby", options.labelledBy);
  const bitmaps = new Set<ImageBitmap>();
  const textures = new Set<Texture>();
  const manager = new LoadingManager();
  // Our texture plugin consumes the validated embedded slices directly.
  // Every URL request, including data/blob URLs authored in the document, is denied.
  manager.setURLModifier(() => {
    throw new Error("External model resources are unsupported.");
  });

  function releaseObject(object: Object3D) {
    const geometries = new Set<BufferGeometry>();
    const materials = new Set<Material>();
    object.traverse((child) => {
      if (!(child instanceof Mesh)) return;
      geometries.add(child.geometry);
      for (const material of Array.isArray(child.material) ? child.material : [child.material])
        materials.add(material);
    });
    geometries.forEach((geometry) => geometry.dispose());
    materials.forEach((material) => material.dispose());
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    loaded = false;
    options.signal.removeEventListener("abort", dispose);
    canvas.removeEventListener("webglcontextlost", lost);
    observer?.disconnect();
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    controls?.removeEventListener("change", invalidate);
    controls?.dispose();
    if (model) releaseObject(model);
    textures.forEach((texture) => texture.dispose());
    textures.clear();
    bitmaps.forEach((bitmap) => bitmap.close());
    bitmaps.clear();
    renderer?.renderLists.dispose();
    renderer?.dispose();
    renderer?.forceContextLoss();
    canvas.remove();
    model = undefined;
    scene = undefined;
    controls = undefined;
    renderer = undefined;
    camera = undefined;
  }
  function current() {
    if (disposed || options.signal.aborted) throw abortError();
  }
  function lost(event: Event) {
    event.preventDefault();
    if (disposed) return;
    dispose();
    options.onFailure();
  }
  function invalidate() {
    if (disposed || !loaded || frame !== null) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      if (disposed || !renderer || !scene || !camera) return;
      try {
        renderer.render(scene, camera);
      } catch {
        dispose();
        options.onFailure();
      }
    });
  }
  function resize() {
    if (disposed || !renderer || !camera) return;
    const box = host.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const reduction = Math.min(1, 2048 / box.width, 2048 / box.height);
    const width = Math.max(1, Math.round(box.width * reduction));
    const height = Math.max(1, Math.round(box.height * reduction));
    const ratio = Math.min(
      window.devicePixelRatio || 1,
      1.5,
      Math.sqrt(1_000_000 / (width * height)),
    );
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    camera.aspect = box.width / box.height;
    camera.updateProjectionMatrix();
    invalidate();
  }
  options.signal.addEventListener("abort", dispose, { once: true });
  canvas.addEventListener("webglcontextlost", lost);
  try {
    current();
    if (typeof WebGL2RenderingContext === "undefined")
      throw new Error("3D preview is unavailable in this browser.");
    const { bytes, inspection } = await fetchInspectedGlb(asset, options.base, options.signal);
    current();
    if (inspection.images.length && typeof createImageBitmap !== "function") {
      throw new Error("3D textures are unavailable in this browser.");
    }
    const loader = new GLTFLoader(manager);
    const imagePromises = new Map<number, Promise<ImageBitmap>>();
    let decoding: Promise<unknown> = Promise.resolve();
    function image(index: number): Promise<ImageBitmap> {
      const cached = imagePromises.get(index);
      if (cached) return cached;
      const input = inspection.images[index];
      if (!input) return Promise.reject(new Error("Invalid embedded model image."));
      const pending = decoding.then(async () => {
        current();
        const bitmap = await createImageBitmap(
          new Blob([input.bytes.slice().buffer], { type: input.mime }),
          {
            premultiplyAlpha: "none",
            colorSpaceConversion: "none",
          },
        );
        if (disposed || options.signal.aborted) {
          bitmap.close();
          throw abortError();
        }
        // ImageBitmap applies EXIF orientation; a quarter-turn preserves the verified pixel charge.
        const encodedDimensions = bitmap.width === input.width && bitmap.height === input.height;
        const transposedDimensions = bitmap.width === input.height && bitmap.height === input.width;
        if (!encodedDimensions && !transposedDimensions) {
          bitmap.close();
          throw new Error("Model texture dimensions changed.");
        }
        bitmaps.add(bitmap);
        return bitmap;
      });
      imagePromises.set(index, pending);
      decoding = pending;
      return pending;
    }
    loader.register((parser) => ({
      name: "ILWIR_static_embedded_textures",
      // The exact bytes were inspected immediately before parsing. The strict
      // profile admits only these integer references and sampler enum values.
      loadTexture: async (index) => {
        const plan = parser.json as TexturePlan;
        const row = plan.textures?.[index];
        if (!row) throw new Error("Invalid model texture reference.");
        const bitmap = await image(row.source);
        current();
        const texture = new Texture(bitmap);
        textures.add(texture);
        texture.flipY = false;
        const sampler = row.sampler === undefined ? {} : plan.samplers?.[row.sampler];
        if (!sampler) throw new Error("Invalid model sampler reference.");
        texture.magFilter = sampler.magFilter === 9728 ? NearestFilter : LinearFilter;
        texture.minFilter = filters.get(sampler.minFilter ?? 9987) ?? LinearMipmapLinearFilter;
        texture.wrapS = wraps.get(sampler.wrapS ?? 10497) ?? RepeatWrapping;
        texture.wrapT = wraps.get(sampler.wrapT ?? 10497) ?? RepeatWrapping;
        texture.generateMipmaps =
          texture.minFilter !== NearestFilter && texture.minFilter !== LinearFilter;
        texture.needsUpdate = true;
        return texture;
      },
    }));
    const result = await loader.parseAsync(bytes.buffer, "");
    if (disposed || options.signal.aborted) {
      releaseObject(result.scene);
      throw abortError();
    }
    model = result.scene;
    const bounds = inspection.summary.worldBounds;
    const box = new Box3(new Vector3(...bounds.min), new Vector3(...bounds.max));
    const center = box.getCenter(new Vector3());
    const radius = box.getSize(new Vector3()).length() / 2;
    if (!Number.isFinite(radius) || radius <= 0) throw new Error("Model bounds are unavailable.");
    const normalized = new Group();
    normalized.scale.setScalar(1 / radius);
    normalized.position.copy(center).multiplyScalar(-1 / radius);
    normalized.add(model);
    scene = new Scene();
    scene.add(normalized);
    scene.add(new AmbientLight(0xffffff, 1.5));
    const key = new DirectionalLight(0xffffff, 3);
    key.position.set(3, 4, 5);
    scene.add(key);
    const fill = new DirectionalLight(0xffffff, 1);
    fill.position.set(-3, 1, -2);
    scene.add(fill);
    camera = new PerspectiveCamera(40, 4 / 3, 0.01, 100);
    resetPosition = new Vector3(2.4, 1.2, 4);
    camera.position.copy(resetPosition);
    renderer = new WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: "low-power",
      failIfMajorPerformanceCaveat: true,
    });
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.toneMapping = ACESFilmicToneMapping;
    controls = new OrbitControls(camera, canvas);
    controls.enableDamping = false;
    controls.autoRotate = false;
    controls.enablePan = false;
    controls.minDistance = 1.25;
    controls.maxDistance = 12;
    controls.minPolarAngle = 0.05;
    controls.maxPolarAngle = Math.PI - 0.05;
    controls.rotateSpeed = 0.7;
    controls.zoomSpeed = 0.75;
    controls.addEventListener("change", invalidate);
    current();
    host.append(canvas);
    loaded = true;
    observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();
    controls.update();
    invalidate();
    return {
      dispose,
      rotate(horizontal, vertical) {
        if (disposed || !camera || !controls) return;
        const offset = camera.position.clone().sub(controls.target);
        const spherical = new Spherical().setFromVector3(offset);
        spherical.theta += horizontal;
        spherical.phi = Math.min(Math.PI - 0.05, Math.max(0.05, spherical.phi + vertical));
        camera.position.setFromSpherical(spherical).add(controls.target);
        controls.update();
        invalidate();
      },
      zoom(factor) {
        if (disposed || !camera || !controls) return;
        const offset = camera.position.clone().sub(controls.target);
        const distance = Math.min(12, Math.max(1.25, offset.length() * factor));
        camera.position.copy(controls.target).add(offset.setLength(distance));
        controls.update();
        invalidate();
      },
      reset() {
        if (disposed || !camera || !controls || !resetPosition) return;
        camera.position.copy(resetPosition);
        controls.target.set(0, 0, 0);
        controls.update();
        invalidate();
      },
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
