// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  GLB_LIMITS,
  GLB_STATIC_PROFILE,
  hasGlb2Header,
  inspectStaticGlb,
} from "@/lib/store/media-glb";
import {
  addImage,
  headerOnlyPng,
  packGlb,
  packGlbText,
  triangleFixture,
  type GlbFixture,
  type FixtureNode,
} from "./fixtures/media-glb";

const inspect = (fixture: GlbFixture) => inspectStaticGlb(packGlb(fixture.json, fixture.binary));

describe("static GLB geometry inspection", () => {
  it("reports measured scene bounds and conservative resource charges without authored metadata", () => {
    const fixture = triangleFixture();
    fixture.json.asset.generator = "a model author";
    const result = inspect(fixture);
    expect(GLB_STATIC_PROFILE).toBe("ilwir-glb-static-v1");
    expect(result).toEqual({
      summary: {
        policyVersion: 1,
        nodeCount: 1,
        meshCount: 1,
        primitiveCount: 1,
        vertexCount: 3,
        triangleCount: 1,
        materialCount: 0,
        textureCount: 0,
        geometryBytes: 120,
        worldBounds: { min: [0, 0, 0], max: [1, 1, 0] },
      },
      images: [],
      headerTexturePixels: 0,
    });
    expect(JSON.stringify(result.summary)).not.toContain("model author");
    expect(result.summary).not.toHaveProperty("texturePixels");
  });

  it.each([5121, 5123, 5125] as const)("accepts bounded unsigned index type %i", (indexType) => {
    expect(inspect(triangleFixture({ indexType })).summary.triangleCount).toBe(1);
  });

  it("supports real interleaved positions/UVs, supplied normals and unindexed triangles", () => {
    const result = inspect(
      triangleFixture({ uvs: true, interleaved: true, normals: true, indices: null }),
    );
    expect(result.summary.geometryBytes).toBe(192);
    expect(result.summary.worldBounds).toEqual({ min: [0, 0, 0], max: [1, 1, 0] });
  });

  it("uses actual indexed geometry, not unused accessor extremes, for world bounds", () => {
    const fixture = triangleFixture({ positions: [0, 0, 0, 1, 0, 0, 0, 1, 0, 999, 999, 999] });
    expect(inspect(fixture).summary).toMatchObject({
      vertexCount: 4,
      worldBounds: { min: [0, 0, 0], max: [1, 1, 0] },
    });
  });

  it("composes parent TRS transforms and counts repeated mesh instances", () => {
    const fixture = triangleFixture();
    fixture.json.nodes = [
      { translation: [10, 20, 30], children: [1, 2] },
      { mesh: 0, scale: [2, 3, 1] },
      { mesh: 0, translation: [-5, 0, 0] },
    ];
    expect(inspect(fixture).summary).toMatchObject({
      nodeCount: 3,
      meshCount: 1,
      primitiveCount: 2,
      vertexCount: 6,
      triangleCount: 2,
      worldBounds: { min: [5, 20, 30], max: [12, 23, 30] },
    });
  });

  it("applies a unit quaternion rotation and affine matrix to measured bounds", () => {
    const fixture = triangleFixture();
    fixture.json.nodes[0].rotation = [0, 0, Math.SQRT1_2, Math.SQRT1_2];
    const rotated = inspect(fixture).summary.worldBounds;
    expect(rotated.min[0]).toBeCloseTo(-1);
    expect(rotated.max[1]).toBeCloseTo(1);
    delete fixture.json.nodes[0].rotation;
    fixture.json.nodes[0].matrix = [2, 0, 0, 0, 0, 3, 0, 0, 0, 0, 1, 0, -5, 7, 9, 1];
    expect(inspect(fixture).summary.worldBounds).toEqual({ min: [-5, 7, 9], max: [-3, 10, 9] });
  });

  it("honors the byteOffset of a subarray rather than reading its surrounding allocation", () => {
    const fixture = triangleFixture();
    const packed = packGlb(fixture.json, fixture.binary);
    const surrounding = new Uint8Array(packed.length + 9);
    surrounding.set(packed, 5);
    expect(inspectStaticGlb(surrounding.subarray(5, 5 + packed.length)).summary.triangleCount).toBe(
      1,
    );
  });

  it("accepts JSON bounds that round to their actual float32 values", () => {
    const fixture = triangleFixture({ positions: [0, 0, 0, 0.1, 0, 0, 0, 0.2, 0] });
    expect(inspect(fixture).summary.worldBounds.max[0]).toBe(Math.fround(0.1));
  });
});

describe("GLB container and authored resource boundaries", () => {
  it.each([
    ["magic", 0, 0],
    ["version", 4, 1],
    ["total length", 8, 12],
    ["JSON chunk type", 16, 0x004e4942],
    ["unaligned JSON length", 12, 5],
  ] as const)("rejects incorrect %s", (_label, offset, value) => {
    const fixture = triangleFixture();
    const bytes = packGlb(fixture.json, fixture.binary);
    new DataView(bytes.buffer).setUint32(offset, value, true);
    expect(() => inspectStaticGlb(bytes)).toThrow();
  });

  it("rejects truncation, trailing chunks and nonzero BIN padding", () => {
    const fixture = triangleFixture();
    const bytes = packGlb(fixture.json, fixture.binary);
    expect(() => inspectStaticGlb(bytes.subarray(0, bytes.length - 1))).toThrow(/length/);
    const extra = new Uint8Array(bytes.length + 8);
    extra.set(bytes);
    new DataView(extra.buffer).setUint32(8, extra.length, true);
    expect(() => inspectStaticGlb(extra)).toThrow(/BIN/);
    bytes[bytes.length - 1] = 1;
    expect(() => inspectStaticGlb(bytes)).toThrow(/padding/);
  });

  it("bounds bytes, JSON length, nesting, entries, string lengths and invalid UTF-8", () => {
    expect(() => inspectStaticGlb(new Uint8Array(GLB_LIMITS.bytes + 1))).toThrow(/20 MiB/);
    const fixture = triangleFixture();
    const bytes = packGlb(fixture.json, fixture.binary);
    new DataView(bytes.buffer).setUint32(12, GLB_LIMITS.jsonBytes + 4, true);
    expect(() => inspectStaticGlb(bytes)).toThrow(/JSON/);
    const nested = '{"x":' + "[".repeat(40) + "0" + "]".repeat(40) + "}";
    expect(() => inspectStaticGlb(packGlbText(nested, fixture.binary))).toThrow(/deeply/);
    expect(() =>
      inspectStaticGlb(packGlbText('{"x":[' + "0,".repeat(17000) + "0]}", fixture.binary)),
    ).toThrow(/complex/);
    expect(() =>
      inspectStaticGlb(packGlbText('{"x":"' + "a".repeat(9000) + '"}', fixture.binary)),
    ).toThrow(/long/);
    const badUtf8 = packGlb(fixture.json, fixture.binary);
    badUtf8[21] = 0xff;
    expect(() => inspectStaticGlb(badUtf8)).toThrow(/UTF-8/);
    const nullPadding = packGlbText(JSON.stringify(fixture.json) + "\u0000", fixture.binary);
    expect(() => inspectStaticGlb(nullPadding)).toThrow(/padding/);
  });

  it("checks asset version and distinguishes a magic header from full validation", () => {
    const fixture = triangleFixture();
    fixture.json.asset.version = "1.0";
    const bytes = packGlb(fixture.json, fixture.binary);
    expect(hasGlb2Header(bytes)).toBe(true);
    expect(hasGlb2Header(bytes.subarray(0, 8))).toBe(false);
    expect(() => inspectStaticGlb(bytes)).toThrow(/version/);
  });

  it.each([
    "https://untrusted.example/mesh.bin",
    "data:application/octet-stream;base64,AA==",
    "blob:authored",
    "../mesh.bin",
  ])("rejects authored buffer URI %s", (uri) => {
    const fixture = triangleFixture();
    fixture.json.buffers[0].uri = uri;
    expect(() => inspect(fixture)).toThrow(/URIs/);
  });

  it.each([
    "extensions",
    "extensionsUsed",
    "extensionsRequired",
    "animations",
    "skins",
    "cameras",
    "extras",
  ])("rejects unsupported root feature %s even when optional or empty", (key) => {
    const fixture = triangleFixture();
    fixture.json[key] = [];
    expect(() => inspect(fixture)).toThrow(/unsupported/);
  });

  it.each([
    (fixture: GlbFixture) => {
      fixture.json.meshes[0].primitives[0].targets = [];
    },
    (fixture: GlbFixture) => {
      fixture.json.meshes[0].primitives[0].attributes.COLOR_0 = 0;
    },
    (fixture: GlbFixture) => {
      fixture.json.accessors[0].sparse = {};
    },
    (fixture: GlbFixture) => {
      fixture.json.nodes[0].extensions = {};
    },
    (fixture: GlbFixture) => {
      fixture.json.nodes[0].skin = 0;
    },
  ])("rejects unsupported nested geometry features", (mutate) => {
    const fixture = triangleFixture();
    mutate(fixture);
    expect(() => inspect(fixture)).toThrow(/unsupported/);
  });
});

describe("actual accessor and scene validation", () => {
  it("requires the final padded interleave stride used by the installed renderer", () => {
    const fixture = triangleFixture({ indices: null });
    const padded = new Uint8Array(44);
    const data = new DataView(padded.buffer);
    [0, 0, 0, 1, 0, 0, 0, 1, 0].forEach((value, i) =>
      data.setFloat32(Math.floor(i / 3) * 16 + (i % 3) * 4, value, true),
    );
    fixture.binary = padded;
    fixture.json.buffers[0].byteLength = padded.length;
    fixture.json.bufferViews[0].byteLength = padded.length;
    fixture.json.bufferViews[0].byteStride = 16;
    expect(() => inspect(fixture)).toThrow(/final stride/);
  });

  it("rejects an attribute that crosses its vertex stride despite fitting the buffer view", () => {
    const fixture = triangleFixture({ indices: null });
    const padded = new Uint8Array(64);
    const data = new DataView(padded.buffer);
    [0, 0, 0, 1, 0, 0, 0, 1, 0].forEach((value, i) =>
      data.setFloat32(12 + Math.floor(i / 3) * 16 + (i % 3) * 4, value, true),
    );
    fixture.binary = padded;
    fixture.json.buffers[0].byteLength = padded.length;
    fixture.json.bufferViews[0].byteLength = padded.length;
    fixture.json.bufferViews[0].byteStride = 16;
    fixture.json.accessors[0].byteOffset = 12;
    expect(() => inspect(fixture)).toThrow(/crosses its vertex stride/);
  });

  it.each([
    [
      "out of bounds view",
      (f: GlbFixture) => {
        f.json.bufferViews[0].byteLength += 100;
      },
    ],
    [
      "out of bounds accessor",
      (f: GlbFixture) => {
        f.json.accessors[0].count = 4;
      },
    ],
    [
      "misaligned accessor",
      (f: GlbFixture) => {
        f.json.accessors[0].byteOffset = 1;
      },
    ],
    [
      "invalid stride",
      (f: GlbFixture) => {
        f.json.bufferViews[0].byteStride = 10;
      },
    ],
    [
      "undersized stride",
      (f: GlbFixture) => {
        f.json.bufferViews[0].byteStride = 4;
      },
    ],
    [
      "signed indices",
      (f: GlbFixture) => {
        f.json.accessors[1].componentType = 5122;
      },
    ],
    [
      "normalized attributes",
      (f: GlbFixture) => {
        f.json.accessors[0].normalized = true;
      },
    ],
    [
      "missing position bounds",
      (f: GlbFixture) => {
        delete f.json.accessors[0].min;
      },
    ],
    [
      "forged position bounds",
      (f: GlbFixture) => {
        f.json.accessors[0].max = [2, 1, 0];
      },
    ],
    [
      "vertex/index view confusion",
      (f: GlbFixture) => {
        f.json.bufferViews[0].target = 34963;
      },
    ],
    [
      "triangle strip",
      (f: GlbFixture) => {
        f.json.meshes[0].primitives[0].mode = 5;
      },
    ],
    [
      "incomplete triangle",
      (f: GlbFixture) => {
        f.json.accessors[1].count = 2;
      },
    ],
  ] as const)("rejects %s", (_label, mutate) => {
    const fixture = triangleFixture();
    mutate(fixture);
    expect(() => inspect(fixture)).toThrow();
  });

  it.each([NaN, Infinity, -Infinity, 1_000_001])("rejects actual binary coordinate %s", (value) => {
    const fixture = triangleFixture();
    new DataView(fixture.binary.buffer).setFloat32(0, value, true);
    expect(() => inspect(fixture)).toThrow(/numeric/);
  });

  it.each([3, 65535])("rejects out-of-range or restart index %i", (index) => {
    expect(() => inspect(triangleFixture({ indices: [0, 1, index] }))).toThrow(/index/);
  });

  it("rejects attribute count mismatches, malformed normals and missing interleave stride", () => {
    const counts = triangleFixture({ uvs: true });
    counts.json.accessors[1].count = 2;
    expect(() => inspect(counts)).toThrow(/count/);
    const normal = triangleFixture({ normals: true });
    const view = normal.json.bufferViews[normal.json.accessors[1].bufferView];
    new DataView(normal.binary.buffer).setFloat32(view.byteOffset, 2, true);
    expect(() => inspect(normal)).toThrow(/unit length/);
    const interleaved = triangleFixture({ uvs: true, interleaved: true });
    delete interleaved.json.bufferViews[0].byteStride;
    expect(() => inspect(interleaved)).toThrow();
  });

  it.each<[string, FixtureNode[]]>([
    ["cycle", [{ children: [1] }, { mesh: 0, children: [0] }]],
    ["multiple parents", [{ children: [2] }, { children: [2] }, { mesh: 0 }]],
    ["duplicate child", [{ children: [1, 1] }, { mesh: 0 }]],
    ["singular transform", [{ mesh: 0, scale: [0, 1, 1] }]],
    ["nonunit quaternion", [{ mesh: 0, rotation: [0, 0, 1, 1] }]],
    [
      "world overflow",
      [
        { scale: [1_000_000, 1, 1], children: [1] },
        { mesh: 0, translation: [2, 0, 0] },
      ],
    ],
  ])("rejects %s", (_label, nodes) => {
    const fixture = triangleFixture();
    fixture.json.nodes = nodes;
    expect(() => inspect(fixture)).toThrow();
  });

  it("rejects roots with parents, duplicate roots and a second scene", () => {
    const fixture = triangleFixture();
    fixture.json.nodes.push({ children: [0] });
    expect(() => inspect(fixture)).toThrow(/roots/);
    fixture.json.nodes.pop();
    fixture.json.scenes[0].nodes = [0, 0];
    expect(() => inspect(fixture)).toThrow(/duplicate/);
    fixture.json.scenes = [{ nodes: [0] }, { nodes: [0] }];
    expect(() => inspect(fixture)).toThrow(/array/);
  });

  it("validates deep unreachable graph chains regardless of node ordering", () => {
    const fixture = triangleFixture();
    fixture.json.nodes = [
      { mesh: 0 },
      ...Array.from({ length: 33 }, (_, index) => (index === 0 ? {} : { children: [index] })),
    ];
    expect(() => inspect(fixture)).toThrow(/deep/);
  });

  it("rejects skewed matrices, perspective matrices and mixed transform representations", () => {
    const fixture = triangleFixture();
    fixture.json.nodes[0].matrix = [1, 0, 0, 0, 1, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    expect(() => inspect(fixture)).toThrow(/decompose/);
    fixture.json.nodes[0].matrix = [1, 0, 0, 0.5, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    expect(() => inspect(fixture)).toThrow(/affine/);
    fixture.json.nodes[0].translation = [0, 0, 0];
    expect(() => inspect(fixture)).toThrow(/mix/);
  });

  it("rejects an empty or wholly degenerate scene", () => {
    const fixture = triangleFixture();
    delete fixture.json.nodes[0].mesh;
    expect(() => inspect(fixture)).toThrow(/nondegenerate/);
    expect(() => inspect(triangleFixture({ positions: [0, 0, 0, 1, 1, 1, 2, 2, 2] }))).toThrow(
      /nondegenerate/,
    );
  });
});

describe("resource amplification and embedded textures", () => {
  it("counts repeated mesh instances toward the primitive budget", () => {
    const fixture = triangleFixture();
    fixture.json.nodes = Array.from({ length: 65 }, () => ({ mesh: 0 }));
    fixture.json.scenes[0].nodes = fixture.json.nodes.map((_, i) => i);
    expect(() => inspect(fixture)).toThrow(/instances/);
  });

  it("counts repeated mesh positions toward the vertex budget", () => {
    const positions = Array.from({ length: 10_000 * 3 }, (_, i) => (i === 3 || i === 7 ? 1 : 0));
    const fixture = triangleFixture({ positions });
    fixture.json.nodes = Array.from({ length: 61 }, () => ({ mesh: 0 }));
    fixture.json.scenes[0].nodes = fixture.json.nodes.map((_, i) => i);
    expect(() => inspect(fixture)).toThrow(/instances/);
  });

  it("counts repeated indexed triangles toward the triangle budget", () => {
    const fixture = triangleFixture({ indices: Array.from({ length: 300_003 }, (_, i) => i % 3) });
    fixture.json.nodes.push({ mesh: 0 });
    fixture.json.scenes[0].nodes.push(1);
    expect(() => inspect(fixture)).toThrow(/instances/);
  });

  it("charges overlapping view copies instead of trusting the compact file size", () => {
    const fixture = triangleFixture();
    fixture.binary = new Uint8Array(1024 * 1024);
    fixture.binary.set(new Uint8Array([0, 0, 0, 0]));
    fixture.json.buffers[0].byteLength = fixture.binary.length;
    fixture.json.bufferViews = Array.from({ length: 17 }, () => ({
      buffer: 0,
      byteOffset: 0,
      byteLength: fixture.binary.length,
      target: 34962,
    }));
    fixture.json.accessors = fixture.json.bufferViews.map((_, bufferView) => ({
      bufferView,
      componentType: 5126,
      count: 3,
      type: "VEC3",
      min: [0, 0, 0],
      max: [0, 0, 0],
    }));
    expect(() => inspect(fixture)).toThrow(/16 MiB/);
  });

  it("returns bounded embedded slices but reserves decoded pixel proof for the server", () => {
    const fixture = triangleFixture({ uvs: true });
    addImage(fixture, headerOnlyPng(2, 3), "image/png", 2);
    const result = inspect(fixture);
    expect(result.summary.textureCount).toBe(2);
    expect(result.headerTexturePixels).toBe(12);
    expect(result.images).toHaveLength(1);
    expect(result.images[0]).toMatchObject({ width: 2, height: 3, copies: 2, mime: "image/png" });
    expect(result.summary).not.toHaveProperty("texturePixels");
  });

  it("rejects aggregate texture pixels including duplicated GPU texture declarations", () => {
    const fixture = triangleFixture({ uvs: true });
    addImage(fixture, headerOnlyPng(1600, 1600), "image/png", 2);
    expect(() => inspect(fixture)).toThrow(/four megapixels/);
  });

  it("checks embedded MIME, requires UVs and rejects authored texture URLs", () => {
    const mime = triangleFixture({ uvs: true });
    addImage(mime, headerOnlyPng(), "image/jpeg");
    expect(() => inspect(mime)).toThrow(/MIME/);
    const uv = triangleFixture();
    addImage(uv, headerOnlyPng());
    expect(() => inspect(uv)).toThrow(/UV/);
    const uri = triangleFixture({ uvs: true });
    addImage(uri, headerOnlyPng());
    uri.json.images![0].uri = "data:image/png;base64,AA==";
    expect(() => inspect(uri)).toThrow(/URIs/);
  });

  it("rejects image/geometry view aliasing even for an unused accessor", () => {
    const fixture = triangleFixture({ uvs: true });
    addImage(fixture, headerOnlyPng());
    const imageView = fixture.json.images![0].bufferView;
    fixture.json.accessors.push({
      bufferView: imageView,
      componentType: 5121,
      count: 3,
      type: "SCALAR",
    });
    expect(() => inspect(fixture)).toThrow(/share a view/);
  });

  it("rejects unsupported materials and missing texture dependencies", () => {
    const fixture = triangleFixture();
    fixture.json.materials = [{ alphaMode: "BLEND" }];
    expect(() => inspect(fixture)).toThrow(/opaque/);
    fixture.json.materials = [{ normalTexture: { index: 0 } }];
    expect(() => inspect(fixture)).toThrow(/unsupported/);
    fixture.json.materials = [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }];
    expect(() => inspect(fixture)).toThrow(/index/);
  });

  it("caps all declared images, including images not referenced by a material", () => {
    const fixture = triangleFixture();
    for (let i = 0; i < 5; i++) addImage(fixture, headerOnlyPng(), "image/png", 0);
    expect(() => inspect(fixture)).toThrow(/array/);
  });
});
