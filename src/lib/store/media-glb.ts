import { artworkMime } from "./merchant-artwork";
import { rasterSize } from "./media-raster";

/** This deliberately supports a bounded static subset, not arbitrary glTF. */
export const GLB_STATIC_PROFILE = "ilwir-glb-static-v1" as const;
export const GLB_LIMITS = Object.freeze({
  bytes: 20 * 1024 * 1024,
  jsonBytes: 512 * 1024,
  jsonDepth: 32,
  jsonEntries: 16_384,
  nodes: 128,
  meshes: 64,
  primitives: 64,
  materials: 32,
  textures: 4,
  accessors: 512,
  bufferViews: 512,
  vertices: 600_000,
  triangles: 200_000,
  geometryBytes: 16 * 1024 * 1024,
  texturePixels: 4_000_000,
  coordinate: 1_000_000,
});

export type GlbVector = [number, number, number];
export type GlbStaticSummary = {
  policyVersion: 1;
  nodeCount: number;
  meshCount: number;
  primitiveCount: number;
  vertexCount: number;
  triangleCount: number;
  materialCount: number;
  textureCount: number;
  texturePixels: number;
  /** Conservative storage charge: geometry views, accessor outputs and a missing-normal reserve. */
  geometryBytes: number;
  worldBounds: { min: GlbVector; max: GlbVector };
};
export type GlbEmbeddedImage = {
  mime: "image/jpeg" | "image/png";
  bytes: Uint8Array;
  width: number;
  height: number;
  /** Duplicate texture declarations can allocate distinct GPU textures. */
  copies: number;
};
export type GlbInspection = {
  summary: Omit<GlbStaticSummary, "texturePixels">;
  images: GlbEmbeddedImage[];
  /** Header observation only. The server must decode every image before issuing a receipt. */
  headerTexturePixels: number;
};

type ObjectValue = Record<string, unknown>;
type BufferView = { offset: number; length: number; stride?: number; target?: number };
type Accessor = {
  view: number;
  offset: number;
  count: number;
  components: number;
  componentType: number;
  componentBytes: number;
  stride: number;
  min: number[];
  max: number[];
  read: (index: number, component?: number) => number;
};
type Primitive = { position: Accessor; indices: Accessor | null; triangles: number };
type Node = { mesh: number | null; children: number[]; matrix: number[] };
const identity = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

function fail(message: string): never {
  // All callers pass static policy messages, never authored names or metadata.
  throw new Error("Unsupported GLB: " + message);
}
function integer(value: unknown, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min || value > max)
    fail("an index, length or count is outside the supported bounds.");
  return value;
}
function finite(
  value: unknown,
  min: number = -GLB_LIMITS.coordinate,
  max: number = GLB_LIMITS.coordinate,
): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max)
    fail("a numeric value is not finite or is outside the supported bounds.");
  return value;
}
function object(value: unknown, allowed: readonly string[]): ObjectValue {
  if (!value || typeof value !== "object" || Array.isArray(value))
    fail("an object has an invalid shape.");
  const record = value as ObjectValue;
  if (Object.keys(record).some((key) => !allowed.includes(key)))
    fail("unsupported properties, URIs or extensions are present.");
  if ("name" in record && (typeof record.name !== "string" || record.name.length > 256))
    fail("a resource name is too long.");
  return record;
}
function array(value: unknown, max: number, required = false): unknown[] {
  if (value === undefined && !required) return [];
  if (!Array.isArray(value) || value.length > max || (required && value.length === 0))
    fail("a resource array is missing or exceeds its limit.");
  return value;
}
function numbers(value: unknown, length: number, min?: number, max?: number): number[] {
  if (!Array.isArray(value) || value.length !== length)
    fail("a numeric vector has an invalid shape.");
  return value.map((v) => finite(v, min, max));
}
function ref(value: unknown, length: number): number {
  return integer(value, 0, length - 1);
}
function optionalBoolean(value: unknown) {
  if (value !== undefined && typeof value !== "boolean") fail("a boolean has an invalid shape.");
}
function unique(values: number[]): number[] {
  if (new Set(values).size !== values.length)
    fail("duplicate scene or child references are unsupported.");
  return values;
}

export function hasGlb2Header(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 12) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return view.getUint32(0, true) === 0x46546c67 && view.getUint32(4, true) === 2;
}

/** Preflight nesting before JSON.parse; a byte cap alone does not bound recursion depth. */
function checkJsonBudget(text: string) {
  let quoted = false;
  let escaped = false;
  let depth = 0;
  let entries = 0;
  let stringLength = 0;
  for (const char of text) {
    if (quoted) {
      if (++stringLength > 8192) fail("a JSON string is too long.");
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') quoted = false;
    } else if (char === '"') {
      quoted = true;
      stringLength = 0;
      if (++entries > GLB_LIMITS.jsonEntries) fail("the JSON structure is too complex.");
    } else if (char === "{" || char === "[") {
      if (++depth > GLB_LIMITS.jsonDepth) fail("the JSON structure is too deeply nested.");
    } else if (char === "}" || char === "]") {
      if (--depth < 0) fail("the JSON structure is malformed.");
    } else if (char === "," && ++entries > GLB_LIMITS.jsonEntries) {
      fail("the JSON structure is too complex.");
    }
  }
  if (quoted || depth !== 0) fail("the JSON structure is incomplete.");
}

function container(bytes: Uint8Array): { json: unknown; binary: Uint8Array } {
  if (
    !(bytes instanceof Uint8Array) ||
    !(bytes.buffer instanceof ArrayBuffer) ||
    bytes.byteLength < 32 ||
    bytes.byteLength > GLB_LIMITS.bytes ||
    !hasGlb2Header(bytes)
  )
    fail("use a GLB2 file of at most 20 MiB.");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(8, true) !== bytes.byteLength)
    fail("the container length does not match its bytes.");
  const jsonLength = view.getUint32(12, true);
  if (
    view.getUint32(16, true) !== 0x4e4f534a ||
    jsonLength < 4 ||
    jsonLength > GLB_LIMITS.jsonBytes ||
    jsonLength % 4 !== 0
  )
    fail("the first chunk must be bounded, aligned JSON.");
  const binaryHeader = 20 + jsonLength;
  if (binaryHeader + 8 > bytes.byteLength || view.getUint32(binaryHeader + 4, true) !== 0x004e4942)
    fail("exactly one JSON chunk followed by one BIN chunk is required.");
  const binaryLength = view.getUint32(binaryHeader, true);
  if (
    !binaryLength ||
    binaryLength % 4 !== 0 ||
    binaryHeader + 8 + binaryLength !== bytes.byteLength
  )
    fail("the BIN chunk is malformed, truncated or followed by unsupported chunks.");
  const jsonBytes = bytes.subarray(20, binaryHeader);
  if (jsonBytes[0] === 0xef && jsonBytes[1] === 0xbb && jsonBytes[2] === 0xbf)
    fail("the JSON chunk must not contain a byte-order mark.");
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(jsonBytes);
  } catch {
    fail("the JSON chunk is not valid UTF-8.");
  }
  // The final JSON object is followed only by the GLB space padding.
  if (!/} *$/.test(text)) fail("the JSON padding is invalid.");
  checkJsonBudget(text);
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    fail("the JSON chunk is invalid.");
  }
  return { json, binary: bytes.subarray(binaryHeader + 8) };
}

function multiply(a: number[], b: number[]): number[] {
  const out = new Array<number>(16).fill(0);
  for (let column = 0; column < 4; column++) {
    for (let row = 0; row < 4; row++) {
      for (let k = 0; k < 4; k++) out[column * 4 + row] += a[k * 4 + row] * b[column * 4 + k];
      finite(out[column * 4 + row]);
    }
  }
  return out;
}
function nodeMatrix(row: ObjectValue): number[] {
  if (row.matrix !== undefined) {
    if (row.translation !== undefined || row.rotation !== undefined || row.scale !== undefined)
      fail("a node cannot mix a matrix with translation, rotation or scale.");
    const m = numbers(row.matrix, 16);
    if (m[3] !== 0 || m[7] !== 0 || m[11] !== 0 || m[15] !== 1)
      fail("node matrices must be affine transforms.");
    const columns = [
      [m[0], m[1], m[2]],
      [m[4], m[5], m[6]],
      [m[8], m[9], m[10]],
    ];
    const lengths = columns.map((c) => Math.hypot(...c));
    if (lengths.some((n) => n < 1e-8)) fail("singular node transforms are unsupported.");
    for (let i = 0; i < 3; i++)
      for (let j = i + 1; j < 3; j++) {
        const dot = columns[i].reduce((sum, value, k) => sum + value * columns[j][k], 0);
        if (Math.abs(dot / (lengths[i] * lengths[j])) > 1e-5)
          fail("node matrices must decompose into translation, rotation and scale.");
      }
    return m;
  }
  const t = row.translation === undefined ? [0, 0, 0] : numbers(row.translation, 3);
  const s = row.scale === undefined ? [1, 1, 1] : numbers(row.scale, 3);
  if (s.some((n) => Math.abs(n) < 1e-8)) fail("singular node transforms are unsupported.");
  const q = row.rotation === undefined ? [0, 0, 0, 1] : numbers(row.rotation, 4, -1, 1);
  if (Math.abs(Math.hypot(...q) - 1) > 1e-5) fail("node rotations must be unit quaternions.");
  const [x, y, z, w] = q;
  const x2 = x + x,
    y2 = y + y,
    z2 = z + z;
  const xx = x * x2,
    xy = x * y2,
    xz = x * z2;
  const yy = y * y2,
    yz = y * z2,
    zz = z * z2;
  const wx = w * x2,
    wy = w * y2,
    wz = w * z2;
  return [
    (1 - yy - zz) * s[0],
    (xy + wz) * s[0],
    (xz - wy) * s[0],
    0,
    (xy - wz) * s[1],
    (1 - xx - zz) * s[1],
    (yz + wx) * s[1],
    0,
    (xz + wy) * s[2],
    (yz - wx) * s[2],
    (1 - xx - yy) * s[2],
    0,
    t[0],
    t[1],
    t[2],
    1,
  ];
}
function point(m: number[], a: Accessor, index: number): GlbVector {
  const x = a.read(index, 0),
    y = a.read(index, 1),
    z = a.read(index, 2);
  return [
    finite(m[0] * x + m[4] * y + m[8] * z + m[12]),
    finite(m[1] * x + m[5] * y + m[9] * z + m[13]),
    finite(m[2] * x + m[6] * y + m[10] * z + m[14]),
  ];
}

/** No network, renderer, evaluation, decoding or allocation based on unchecked counts. */
export function inspectStaticGlb(bytes: Uint8Array): GlbInspection {
  const packed = container(bytes);
  const json = object(packed.json, [
    "asset",
    "scene",
    "scenes",
    "nodes",
    "meshes",
    "buffers",
    "bufferViews",
    "accessors",
    "materials",
    "textures",
    "images",
    "samplers",
  ]);
  const asset = object(json.asset, ["version", "minVersion", "generator", "copyright"]);
  if (asset.version !== "2.0" || (asset.minVersion !== undefined && asset.minVersion !== "2.0"))
    fail("only glTF asset version 2.0 is supported.");
  for (const key of ["generator", "copyright"]) {
    const metadata = asset[key];
    if (metadata !== undefined && (typeof metadata !== "string" || metadata.length > 256))
      fail("asset metadata is too long.");
  }
  const buffers = array(json.buffers, 1, true);
  const buffer = object(buffers[0], ["byteLength", "name"]);
  const binaryLength = integer(buffer.byteLength, 1, GLB_LIMITS.bytes);
  if (
    binaryLength > packed.binary.length ||
    packed.binary.length - binaryLength > 3 ||
    packed.binary.subarray(binaryLength).some((value) => value !== 0)
  )
    fail("the declared buffer length or BIN padding is invalid.");
  const binary = packed.binary.subarray(0, binaryLength);
  const dataView = new DataView(binary.buffer, binary.byteOffset, binary.byteLength);
  const views = array(json.bufferViews, GLB_LIMITS.bufferViews, true).map((value): BufferView => {
    const row = object(value, [
      "buffer",
      "byteOffset",
      "byteLength",
      "byteStride",
      "target",
      "name",
    ]);
    if (row.buffer !== 0) fail("only the single embedded buffer is supported.");
    const offset = row.byteOffset === undefined ? 0 : integer(row.byteOffset, 0, binaryLength);
    const length = integer(row.byteLength, 1, binaryLength);
    if (offset + length > binaryLength) fail("a buffer view exceeds the embedded buffer.");
    const stride = row.byteStride === undefined ? undefined : integer(row.byteStride, 4, 252);
    if (stride !== undefined && stride % 4 !== 0) fail("vertex strides must be multiples of four.");
    if (row.target !== undefined && row.target !== 34962 && row.target !== 34963)
      fail("an unsupported buffer target is present.");
    return { offset, length, stride, target: row.target as number | undefined };
  });
  const roles = new Map<number, "vertex" | "indices" | "image">();
  function markViewRole(index: number, role: "vertex" | "indices" | "image") {
    if (roles.has(index) && roles.get(index) !== role)
      fail("image, index and vertex data cannot share a view.");
    roles.set(index, role);
    if (
      role === "image" &&
      (views[index].stride !== undefined || views[index].target !== undefined)
    )
      fail("embedded image views cannot have geometry targets or strides.");
    if (role === "indices" && (views[index].stride !== undefined || views[index].target === 34962))
      fail("index views cannot have vertex strides or targets.");
    if (role === "vertex" && views[index].target === 34963)
      fail("vertex views cannot have index targets.");
  }

  let geometryBytes = 0;
  const accessorViews = new Set<number>();
  const accessorRows = array(json.accessors, GLB_LIMITS.accessors, true);
  const accessors = accessorRows.map((value): Accessor => {
    const row = object(value, [
      "bufferView",
      "byteOffset",
      "componentType",
      "normalized",
      "count",
      "type",
      "min",
      "max",
      "name",
    ]);
    const viewIndex = ref(row.bufferView, views.length);
    const view = views[viewIndex];
    const componentType = integer(row.componentType, 5121, 5126);
    const componentBytes =
      componentType === 5121
        ? 1
        : componentType === 5123
          ? 2
          : componentType === 5125 || componentType === 5126
            ? 4
            : fail("unsupported accessor component type.");
    const components =
      row.type === "VEC3"
        ? 3
        : row.type === "VEC2"
          ? 2
          : row.type === "SCALAR"
            ? 1
            : fail("only scalar indices and VEC2/VEC3 attributes are supported.");
    if ((componentType === 5126) !== (components !== 1))
      fail("attributes must be float vectors and indices must be unsigned scalars.");
    optionalBoolean(row.normalized);
    if (row.normalized === true) fail("normalized integer attributes are unsupported.");
    const count = integer(row.count, 1, GLB_LIMITS.vertices);
    const offset = row.byteOffset === undefined ? 0 : integer(row.byteOffset, 0, view.length);
    const elementBytes = componentBytes * components;
    const stride = view.stride ?? elementBytes;
    if (
      stride < elementBytes ||
      stride % componentBytes !== 0 ||
      offset % componentBytes !== 0 ||
      (view.offset + offset) % componentBytes !== 0 ||
      offset + (count - 1) * stride + elementBytes > view.length
    )
      fail("an accessor is misaligned or exceeds its view.");
    if (componentType === 5126 && (offset % 4 !== 0 || (view.offset + offset) % 4 !== 0))
      fail("vertex attributes must be four-byte aligned.");
    if (components === 1 && view.stride !== undefined) fail("indices cannot be interleaved.");
    // Three slices interleaved data into complete count * stride views. An
    // attribute must fit within one stride, including the final padded stride.
    if (view.stride !== undefined && view.stride !== elementBytes) {
      if ((offset % stride) + elementBytes > stride)
        fail("an interleaved attribute crosses its vertex stride.");
      if (Math.floor(offset / stride) * stride + count * stride > view.length)
        fail("an interleaved accessor is missing its complete final stride.");
    }
    markViewRole(viewIndex, components === 1 ? "indices" : "vertex");
    // Charge both a view copy and accessor output. Overlapping and duplicate views
    // remain separately charged, preventing aliasing from hiding renderer allocation.
    if (!accessorViews.has(viewIndex)) {
      accessorViews.add(viewIndex);
      geometryBytes += view.length;
    }
    geometryBytes += count * elementBytes;
    if (geometryBytes > GLB_LIMITS.geometryBytes) fail("decoded geometry exceeds 16 MiB.");
    const read = (index: number, component = 0) => {
      const at = view.offset + offset + index * stride + component * componentBytes;
      return componentType === 5126
        ? dataView.getFloat32(at, true)
        : componentType === 5125
          ? dataView.getUint32(at, true)
          : componentType === 5123
            ? dataView.getUint16(at, true)
            : dataView.getUint8(at);
    };
    const min = new Array<number>(components).fill(Infinity);
    const max = new Array<number>(components).fill(-Infinity);
    for (let index = 0; index < count; index++)
      for (let component = 0; component < components; component++) {
        const value = read(index, component);
        if (componentType === 5126) finite(value);
        min[component] = Math.min(min[component], value);
        max[component] = Math.max(max[component], value);
      }
    for (const [key, measured] of [
      ["min", min],
      ["max", max],
    ] as const) {
      if (row[key] !== undefined) {
        const declared = numbers(
          row[key],
          components,
          componentType === 5126 ? -GLB_LIMITS.coordinate : 0,
          componentType === 5126 ? GLB_LIMITS.coordinate : 0xffffffff,
        );
        if (
          declared.some(
            (value, i) => (componentType === 5126 ? Math.fround(value) : value) !== measured[i],
          )
        )
          fail("accessor bounds do not match the binary values.");
      }
    }
    return {
      view: viewIndex,
      offset,
      count,
      components,
      componentType,
      componentBytes,
      stride,
      min,
      max,
      read,
    };
  });

  const imageRows = array(json.images, GLB_LIMITS.textures);
  const textureRows = array(json.textures, GLB_LIMITS.textures);
  const samplerRows = array(json.samplers, GLB_LIMITS.textures);
  samplerRows.forEach((value) => {
    const row = object(value, ["magFilter", "minFilter", "wrapS", "wrapT", "name"]);
    if (row.magFilter !== undefined && ![9728, 9729].includes(row.magFilter as number))
      fail("unsupported texture magnification filter.");
    if (
      row.minFilter !== undefined &&
      ![9728, 9729, 9984, 9985, 9986, 9987].includes(row.minFilter as number)
    )
      fail("unsupported texture minification filter.");
    for (const key of ["wrapS", "wrapT"])
      if (row[key] !== undefined && ![33071, 33648, 10497].includes(row[key] as number))
        fail("unsupported texture wrapping.");
  });
  const textureSources = textureRows.map((value) => {
    const row = object(value, ["source", "sampler", "name"]);
    if (row.sampler !== undefined) ref(row.sampler, samplerRows.length);
    return ref(row.source, imageRows.length);
  });
  let headerTexturePixels = 0;
  const images = imageRows.map((value, index): GlbEmbeddedImage => {
    const row = object(value, ["bufferView", "mimeType", "name"]);
    const viewIndex = ref(row.bufferView, views.length);
    markViewRole(viewIndex, "image");
    const view = views[viewIndex];
    const raw = binary.subarray(view.offset, view.offset + view.length);
    if (
      (row.mimeType !== "image/jpeg" && row.mimeType !== "image/png") ||
      artworkMime(raw) !== row.mimeType
    )
      fail("textures must be embedded JPEG or PNG bytes with the matching MIME.");
    const size = rasterSize(raw);
    const copies = Math.max(1, textureSources.filter((source) => source === index).length);
    headerTexturePixels += size.width * size.height * copies;
    if (headerTexturePixels > GLB_LIMITS.texturePixels)
      fail("decoded textures exceed four megapixels in total.");
    return { mime: row.mimeType, bytes: raw, ...size, copies };
  });

  const materialRows = array(json.materials, GLB_LIMITS.materials);
  const materials = materialRows.map((value) => {
    const row = object(value, [
      "pbrMetallicRoughness",
      "alphaMode",
      "alphaCutoff",
      "doubleSided",
      "emissiveFactor",
      "name",
    ]);
    optionalBoolean(row.doubleSided);
    if (row.alphaMode !== undefined && row.alphaMode !== "OPAQUE" && row.alphaMode !== "MASK")
      fail("only opaque or alpha-mask materials are supported.");
    if (row.alphaCutoff !== undefined) finite(row.alphaCutoff, 0, 1);
    if (row.emissiveFactor !== undefined) numbers(row.emissiveFactor, 3, 0, 1);
    if (row.pbrMetallicRoughness === undefined) return false;
    const pbr = object(row.pbrMetallicRoughness, [
      "baseColorFactor",
      "metallicFactor",
      "roughnessFactor",
      "baseColorTexture",
    ]);
    if (pbr.baseColorFactor !== undefined) numbers(pbr.baseColorFactor, 4, 0, 1);
    for (const key of ["metallicFactor", "roughnessFactor"])
      if (pbr[key] !== undefined) finite(pbr[key], 0, 1);
    if (pbr.baseColorTexture === undefined) return false;
    const info = object(pbr.baseColorTexture, ["index", "texCoord"]);
    ref(info.index, textureRows.length);
    if (info.texCoord !== undefined && info.texCoord !== 0)
      fail("only the first UV channel is supported.");
    return true;
  });

  const vertexAccessorsByView = new Map<number, Set<number>>();
  function attribute(value: unknown, size: number, count?: number): Accessor {
    const index = ref(value, accessors.length);
    const a = accessors[index];
    if (
      a.componentType !== 5126 ||
      a.components !== size ||
      (count !== undefined && a.count !== count)
    )
      fail("vertex attribute type or count does not match the primitive.");
    markViewRole(a.view, "vertex");
    const used = vertexAccessorsByView.get(a.view) ?? new Set<number>();
    used.add(index);
    vertexAccessorsByView.set(a.view, used);
    if (used.size > 1 && views[a.view].stride === undefined)
      fail("shared vertex views require an explicit stride.");
    return a;
  }
  const checkedNormals = new Set<Accessor>();
  let declaredPrimitives = 0;
  const meshes = array(json.meshes, GLB_LIMITS.meshes, true).map((value): Primitive[] => {
    const row = object(value, ["primitives", "name"]);
    return array(row.primitives, GLB_LIMITS.primitives, true).map((value): Primitive => {
      if (++declaredPrimitives > GLB_LIMITS.primitives) fail("too many mesh primitives.");
      const primitive = object(value, ["attributes", "indices", "material", "mode"]);
      if (primitive.mode !== undefined && primitive.mode !== 4)
        fail("only triangle primitives are supported.");
      const attrs = object(primitive.attributes, ["POSITION", "NORMAL", "TEXCOORD_0"]);
      const position = attribute(attrs.POSITION, 3);
      const positionJson = accessorRows[ref(attrs.POSITION, accessors.length)] as ObjectValue;
      if (positionJson.min === undefined || positionJson.max === undefined)
        fail("positions require accurate min/max bounds.");
      if (attrs.NORMAL !== undefined) {
        const normal = attribute(attrs.NORMAL, 3, position.count);
        if (!checkedNormals.has(normal)) {
          checkedNormals.add(normal);
          for (let i = 0; i < normal.count; i++)
            if (
              Math.abs(Math.hypot(normal.read(i, 0), normal.read(i, 1), normal.read(i, 2)) - 1) >
              0.01
            )
              fail("normal vectors must have unit length.");
        }
      } else {
        // Reserve three floats per vertex when normals are missing. The current
        // loader uses flat shading; later normal generation must fit this reserve.
        geometryBytes += position.count * 12;
        if (geometryBytes > GLB_LIMITS.geometryBytes)
          fail("the missing-normal reserve exceeds the geometry budget.");
      }
      if (attrs.TEXCOORD_0 !== undefined) attribute(attrs.TEXCOORD_0, 2, position.count);
      if (primitive.material !== undefined) {
        const materialIndex = ref(primitive.material, materials.length);
        if (materials[materialIndex] && attrs.TEXCOORD_0 === undefined)
          fail("a textured primitive requires UV coordinates.");
      }
      let indices: Accessor | null = null;
      if (primitive.indices !== undefined) {
        indices = accessors[ref(primitive.indices, accessors.length)];
        if (indices.components !== 1 || indices.componentType === 5126)
          fail("indices must be unsigned scalars.");
        markViewRole(indices.view, "indices");
        const restart =
          indices.componentType === 5121
            ? 255
            : indices.componentType === 5123
              ? 65535
              : 0xffffffff;
        // All unsigned binary values were scanned once above. Reusing their
        // measured maximum also bounds work when many primitives share indices.
        if (indices.max[0] >= position.count || indices.max[0] === restart)
          fail("a triangle index is outside its vertex array or uses a restart value.");
      }
      const count = indices?.count ?? position.count;
      if (count < 3 || count % 3 !== 0 || count / 3 > GLB_LIMITS.triangles)
        fail("triangle data is incomplete or exceeds its limit.");
      return { position, indices, triangles: count / 3 };
    });
  });

  const nodeRows = array(json.nodes, GLB_LIMITS.nodes, true);
  const nodes = nodeRows.map((value): Node => {
    const row = object(value, [
      "mesh",
      "children",
      "matrix",
      "translation",
      "rotation",
      "scale",
      "name",
    ]);
    const children = unique(
      array(row.children, GLB_LIMITS.nodes).map((index) => ref(index, nodeRows.length)),
    );
    return {
      mesh: row.mesh === undefined ? null : ref(row.mesh, meshes.length),
      children,
      matrix: nodeMatrix(row),
    };
  });
  const parents = new Array<number>(nodes.length).fill(0);
  nodes.forEach((node) =>
    node.children.forEach((child) => {
      if (++parents[child] > 1) fail("nodes cannot have multiple parents.");
    }),
  );
  const colors = new Array<number>(nodes.length).fill(0);
  const heights = new Array<number>(nodes.length).fill(0);
  function checkGraph(index: number): number {
    if (colors[index] === 1) fail("the node graph has a cycle.");
    if (colors[index] === 2) return heights[index];
    colors[index] = 1;
    const height = 1 + Math.max(0, ...nodes[index].children.map(checkGraph));
    if (height > GLB_LIMITS.jsonDepth) fail("the node graph is too deep.");
    colors[index] = 2;
    heights[index] = height;
    return height;
  }
  nodes.forEach((_, index) => checkGraph(index));
  const sceneRows = array(json.scenes, 1, true);
  if (json.scene !== undefined && json.scene !== 0) fail("only one scene is supported.");
  const scene = object(sceneRows[0], ["nodes", "name"]);
  const roots = unique(
    array(scene.nodes, GLB_LIMITS.nodes, true).map((index) => ref(index, nodes.length)),
  );
  if (roots.some((index) => parents[index] !== 0)) fail("scene roots cannot also be child nodes.");

  let nodeCount = 0,
    primitiveCount = 0,
    vertexCount = 0,
    triangleCount = 0;
  let nondegenerateTriangle = false;
  const min: GlbVector = [Infinity, Infinity, Infinity];
  const max: GlbVector = [-Infinity, -Infinity, -Infinity];
  function walk(index: number, parent: number[], depth: number) {
    if (depth > GLB_LIMITS.jsonDepth) fail("the rendered node graph is too deep.");
    nodeCount++;
    const node = nodes[index],
      world = multiply(parent, node.matrix);
    for (const primitive of node.mesh === null ? [] : meshes[node.mesh]) {
      primitiveCount++;
      vertexCount += primitive.position.count;
      triangleCount += primitive.triangles;
      if (
        primitiveCount > GLB_LIMITS.primitives ||
        vertexCount > GLB_LIMITS.vertices ||
        triangleCount > GLB_LIMITS.triangles
      )
        fail("rendered mesh instances exceed the scene budget.");
      const vertex = (i: number) =>
        point(world, primitive.position, primitive.indices?.read(i) ?? i);
      for (let i = 0; i < primitive.triangles * 3; i += 3) {
        const a = vertex(i),
          b = vertex(i + 1),
          c = vertex(i + 2);
        for (const p of [a, b, c])
          for (let axis = 0; axis < 3; axis++) {
            min[axis] = Math.min(min[axis], p[axis]);
            max[axis] = Math.max(max[axis], p[axis]);
          }
        if (!nondegenerateTriangle) {
          const u = b.map((n, axis) => n - a[axis]),
            v = c.map((n, axis) => n - a[axis]);
          nondegenerateTriangle =
            Math.hypot(
              u[1] * v[2] - u[2] * v[1],
              u[2] * v[0] - u[0] * v[2],
              u[0] * v[1] - u[1] * v[0],
            ) > 1e-12;
        }
      }
    }
    node.children.forEach((child) => walk(child, world, depth + 1));
  }
  roots.forEach((index) => walk(index, identity(), 1));
  if (!primitiveCount || !nondegenerateTriangle) fail("the scene has no nondegenerate triangles.");
  return {
    summary: {
      policyVersion: 1,
      nodeCount,
      meshCount: meshes.length,
      primitiveCount,
      vertexCount,
      triangleCount,
      materialCount: materials.length,
      textureCount: textureRows.length,
      geometryBytes,
      worldBounds: {
        min: min.map((n) => (n === 0 ? 0 : n)) as GlbVector,
        max: max.map((n) => (n === 0 ? 0 : n)) as GlbVector,
      },
    },
    images,
    headerTexturePixels,
  };
}
