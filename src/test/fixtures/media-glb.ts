/** Small generated fixtures; no external URLs or checked-in binary assets. */
export type FixtureAccessor = {
  bufferView: number;
  byteOffset?: number;
  componentType: number;
  count: number;
  type: string;
  min?: number[];
  max?: number[];
  [key: string]: unknown;
};
export type FixturePrimitive = {
  attributes: Record<string, number>;
  indices?: number;
  material?: number;
  mode?: number;
  [key: string]: unknown;
};
export type FixtureNode = {
  mesh?: number;
  children?: number[];
  translation?: number[];
  rotation?: number[];
  scale?: number[];
  matrix?: number[];
  [key: string]: unknown;
};
export type FixtureJson = {
  asset: { version: string; [key: string]: unknown };
  buffers: { byteLength: number; [key: string]: unknown }[];
  bufferViews: {
    buffer: number;
    byteOffset: number;
    byteLength: number;
    byteStride?: number;
    target?: number;
    [key: string]: unknown;
  }[];
  accessors: FixtureAccessor[];
  meshes: { primitives: FixturePrimitive[]; [key: string]: unknown }[];
  nodes: FixtureNode[];
  scenes: { nodes: number[]; [key: string]: unknown }[];
  scene: number;
  images?: { bufferView: number; mimeType: string; [key: string]: unknown }[];
  textures?: { source: number; [key: string]: unknown }[];
  materials?: Record<string, unknown>[];
  [key: string]: unknown;
};
export type GlbFixture = { json: FixtureJson; binary: Uint8Array };
const align4 = (length: number) => Math.ceil(length / 4) * 4;

export function packGlb(json: unknown, binary: Uint8Array): Uint8Array {
  return packGlbText(JSON.stringify(json), binary);
}
export function packGlbText(json: string, binary: Uint8Array): Uint8Array {
  const encoded = new TextEncoder().encode(json);
  const jsonLength = align4(encoded.length);
  const binaryLength = align4(binary.length);
  const result = new Uint8Array(28 + jsonLength + binaryLength);
  const view = new DataView(result.buffer);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, result.length, true);
  view.setUint32(12, jsonLength, true);
  view.setUint32(16, 0x4e4f534a, true);
  result.fill(32, 20, 20 + jsonLength);
  result.set(encoded, 20);
  view.setUint32(20 + jsonLength, binaryLength, true);
  view.setUint32(24 + jsonLength, 0x004e4942, true);
  result.set(binary, 28 + jsonLength);
  return result;
}
export function appendView(fixture: GlbFixture, bytes: Uint8Array, target?: number): number {
  const offset = align4(fixture.binary.length);
  const binary = new Uint8Array(offset + bytes.length);
  binary.set(fixture.binary);
  binary.set(bytes, offset);
  fixture.binary = binary;
  fixture.json.buffers[0].byteLength = binary.length;
  fixture.json.bufferViews.push({
    buffer: 0,
    byteOffset: offset,
    byteLength: bytes.length,
    ...(target ? { target } : {}),
  });
  return fixture.json.bufferViews.length - 1;
}
function floatBytes(values: number[]): Uint8Array {
  const bytes = new Uint8Array(values.length * 4);
  const view = new DataView(bytes.buffer);
  values.forEach((value, index) => view.setFloat32(index * 4, value, true));
  return bytes;
}
export function triangleFixture(
  options: {
    positions?: number[];
    indices?: number[] | null;
    indexType?: 5121 | 5123 | 5125;
    uvs?: boolean;
    normals?: boolean;
    interleaved?: boolean;
  } = {},
): GlbFixture {
  const positions = options.positions ?? [0, 0, 0, 1, 0, 0, 0, 1, 0];
  const count = positions.length / 3;
  const min = [0, 1, 2].map((axis) => Math.min(...positions.filter((_, i) => i % 3 === axis)));
  const max = [0, 1, 2].map((axis) => Math.max(...positions.filter((_, i) => i % 3 === axis)));
  const fixture: GlbFixture = {
    json: {
      asset: { version: "2.0" },
      buffers: [{ byteLength: 0 }],
      bufferViews: [],
      accessors: [],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
      nodes: [{ mesh: 0 }],
      scenes: [{ nodes: [0] }],
      scene: 0,
    },
    binary: new Uint8Array(),
  };
  const attrs = fixture.json.meshes[0].primitives[0].attributes;
  const uvValues = positions.flatMap((_, i) =>
    i % 3 === 0 ? [positions[i], positions[i + 1]] : [],
  );
  const interleaved = Boolean(options.uvs && options.interleaved);
  const combined = interleaved
    ? positions.flatMap((value, i) =>
        i % 3 === 2
          ? [value, uvValues[Math.floor(i / 3) * 2], uvValues[Math.floor(i / 3) * 2 + 1]]
          : [value],
      )
    : positions;
  const positionView = appendView(fixture, floatBytes(combined), 34962);
  if (interleaved) fixture.json.bufferViews[positionView].byteStride = 20;
  fixture.json.accessors.push({
    bufferView: positionView,
    componentType: 5126,
    count,
    type: "VEC3",
    min,
    max,
  });
  if (options.uvs) {
    const uvView = interleaved ? positionView : appendView(fixture, floatBytes(uvValues), 34962);
    attrs.TEXCOORD_0 = fixture.json.accessors.length;
    fixture.json.accessors.push({
      bufferView: uvView,
      byteOffset: interleaved ? 12 : 0,
      componentType: 5126,
      count,
      type: "VEC2",
    });
  }
  if (options.normals) {
    attrs.NORMAL = fixture.json.accessors.length;
    const normalView = appendView(
      fixture,
      floatBytes(Array.from({ length: count * 3 }, (_, i) => (i % 3 === 2 ? 1 : 0))),
      34962,
    );
    fixture.json.accessors.push({
      bufferView: normalView,
      componentType: 5126,
      count,
      type: "VEC3",
    });
  }
  if (options.indices !== null) {
    const indices = options.indices ?? [0, 1, 2];
    const type = options.indexType ?? 5123;
    const size = type === 5121 ? 1 : type === 5123 ? 2 : 4;
    const bytes = new Uint8Array(indices.length * size);
    const view = new DataView(bytes.buffer);
    indices.forEach((value, i) =>
      type === 5121
        ? view.setUint8(i, value)
        : type === 5123
          ? view.setUint16(i * 2, value, true)
          : view.setUint32(i * 4, value, true),
    );
    const indexView = appendView(fixture, bytes, 34963);
    fixture.json.meshes[0].primitives[0].indices = fixture.json.accessors.length;
    fixture.json.accessors.push({
      bufferView: indexView,
      componentType: type,
      count: indices.length,
      type: "SCALAR",
    });
  }
  return fixture;
}
export function addImage(
  fixture: GlbFixture,
  bytes: Uint8Array,
  mime = "image/png",
  copies = 1,
): void {
  const images = (fixture.json.images ??= []);
  const source = images.length;
  images.push({ bufferView: appendView(fixture, bytes), mimeType: mime });
  const textures = (fixture.json.textures ??= []);
  const texture = textures.length;
  for (let index = 0; index < copies; index++) textures.push({ source });
  if (copies) {
    fixture.json.materials = [{ pbrMetallicRoughness: { baseColorTexture: { index: texture } } }];
    fixture.json.meshes[0].primitives[0].material = 0;
  }
}
/** Structurally valid PNG header/chunks, intentionally no valid compressed pixel data. */
export function headerOnlyPng(width = 2, height = 2): Uint8Array {
  const bytes = new Uint8Array(45);
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10]);
  const view = new DataView(bytes.buffer);
  view.setUint32(8, 13);
  bytes.set([73, 72, 68, 82], 12);
  view.setUint32(16, width);
  view.setUint32(20, height);
  bytes.set([8, 6, 0, 0, 0], 24);
  bytes.set([73, 69, 78, 68], 37);
  return bytes;
}
