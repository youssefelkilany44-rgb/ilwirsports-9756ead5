import { createHash, webcrypto } from "node:crypto";
import { deflateSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { inspectStaticPdf } from "@/lib/store/media-pdf";
import { processStaticPublicPdf } from "@/lib/store/media-pdf.server";
import {
  STATIC_PDF_LIMITS as L,
  STATIC_PDF_PROFILE,
  staticPdfReceiptSchema,
  staticPdfSummarySchema,
} from "@/lib/store/media-pdf-profile";
import {
  buildPdfFixture,
  joinPdfBytes,
  overwritePdfBytes,
  pdfAscii,
  pdfStream,
  replacePdfText,
  staticPdfFixture,
} from "./omnicommerce-03-media-pdf-fixtures";

beforeAll(() => vi.stubGlobal("crypto", webcrypto));
afterAll(() => vi.unstubAllGlobals());

const rejected = (bytes: Uint8Array, message?: RegExp): void => {
  expect(() => inspectStaticPdf(bytes)).toThrow(message ?? /Unsupported static PDF:/);
};
const baseObjects = () => [
  "<< /Type /Catalog /Pages 2 0 R >>",
  "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 300 200] /Resources << /Font << /F1 4 0 R >> >> >>",
  "<< /Type /Page /Parent 2 0 R /Contents 5 0 R >>",
  "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  pdfStream("BT /F1 12 Tf 10 80 Td (Hello) Tj ET"),
];

describe("bounded static PDF profile: positive parsed documents", () => {
  it("walks an actual xref/object graph and counts text operations", () => {
    const fixture = staticPdfFixture();
    const summary = inspectStaticPdf(fixture.bytes);
    expect(summary).toMatchObject({
      policyVersion: 1,
      pdfVersion: "1.4",
      objectCount: 5,
      pageCount: 1,
      fontCount: 1,
      imageCount: 0,
      contentPasses: 1,
      operators: 5,
      glyphs: 10,
      decompressedBytes: 0,
      pages: [{ widthPt: 300, heightPt: 200, rotation: 0, operators: 5, glyphs: 10 }],
    });
    expect(summary.syntaxNodes).toBeGreaterThan(0);
    expect(staticPdfSummarySchema.safeParse(summary).success).toBe(true);
  });

  it.each(["1.3", "1.4"])("supports the declared PDF %s header", (version) => {
    expect(inspectStaticPdf(staticPdfFixture({ version }).bytes).pdfVersion).toBe(version);
  });

  it.each(["\n", "\r\n", "\r"] as const)(
    "accepts exact 20-byte xref entries with %j endings",
    (xrefEol) => {
      expect(inspectStaticPdf(staticPdfFixture({ xrefEol }).bytes).pageCount).toBe(1);
    },
  );

  it.each([
    "Courier",
    "Courier-Bold",
    "Courier-Oblique",
    "Courier-BoldOblique",
    "Helvetica",
    "Helvetica-Bold",
    "Helvetica-Oblique",
    "Helvetica-BoldOblique",
    "Times-Roman",
    "Times-Bold",
    "Times-Italic",
    "Times-BoldItalic",
  ])("supports Latin standard Type1 font %s without an embedded program", (baseFont) => {
    const font =
      "<< /Type /Font /Subtype /Type1 /BaseFont /" + baseFont + " /Encoding /WinAnsiEncoding >>";
    expect(inspectStaticPdf(staticPdfFixture({ font }).bytes).glyphs).toBe(10);
  });

  it("checks raw RGB pixels and charges the image draw plus vector and text", () => {
    const content =
      "q 1 0 0 rg 5 5 20 10 re f Q\nq 32 0 0 32 20 20 cm /Im1 Do Q\n" +
      "BT /F1 12 Tf 20 80 Td (Image and text) Tj ET";
    const summary = inspectStaticPdf(
      staticPdfFixture({
        content,
        image: {
          width: 2,
          height: 2,
          bytes: new Uint8Array([255, 0, 0, 0, 255, 0, 0, 0, 255, 255, 255, 255]),
        },
      }).bytes,
    );
    expect(summary).toMatchObject({
      imageCount: 1,
      imagePixels: 4,
      imageDraws: 1,
      imageDrawPixelCharge: 1024,
    });
    expect(summary.pathSegments).toBe(4);
    expect(summary.glyphs).toBe(14);
  });

  it("treats fake object/xref/EOF spellings inside raw image bytes as pixel data", () => {
    const bytes = pdfAscii("9 0 obj\nxref\ntrailer\n%%EOF\nendstream\nendobj\n");
    const summary = inspectStaticPdf(
      staticPdfFixture({
        content: "q 20 0 0 20 0 0 cm /Im1 Do Q",
        image: { width: bytes.length, height: 1, channels: 1, bytes },
      }).bytes,
    );
    expect(summary.imagePixels).toBe(bytes.length);
    expect(summary.imageDraws).toBe(1);
  });

  it("inherits bounded page resources, geometry and rotation through the page tree", () => {
    const fixture = buildPdfFixture([
      "<< /Type /Catalog /Pages 2 0 R >>",
      "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 300 200] /Rotate 90 /Resources << /Font << /F1 5 0 R >> >> >>",
      "<< /Type /Pages /Parent 2 0 R /Kids [4 0 R] /Count 1 >>",
      "<< /Type /Page /Parent 3 0 R /Contents 6 0 R >>",
      "<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>",
      pdfStream("BT /F1 10 Tf (Inherited) Tj ET"),
    ]);
    expect(inspectStaticPdf(fixture.bytes).pages[0]).toMatchObject({
      widthPt: 300,
      heightPt: 200,
      rotation: 90,
      glyphs: 9,
    });
  });

  it("preserves graphics state across separately bounded content streams", () => {
    const objects = baseObjects();
    objects[2] = "<< /Type /Page /Parent 2 0 R /Contents [5 0 R 6 0 R] >>";
    objects[4] = pdfStream("q BT /F1 12 Tf (A) Tj\n");
    objects.push(pdfStream("(B) Tj ET Q"));
    const summary = inspectStaticPdf(buildPdfFixture(objects).bytes);
    expect(summary).toMatchObject({ contentPasses: 2, glyphs: 2, maximumGraphicsDepth: 1 });
  });

  it.each(["\n", "\r", "\r\n"])("accepts an explicit %j logical-content boundary", (ending) => {
    const objects = baseObjects();
    objects[2] = "<< /Type /Page /Parent 2 0 R /Contents [5 0 R 6 0 R] >>";
    objects[4] = pdfStream("q %" + ending);
    objects.push(pdfStream("Q\n"));
    expect(inspectStaticPdf(buildPdfFixture(objects).bytes).operators).toBe(2);
  });

  it.each(["q %", "q %   "])(
    "refuses trailing comment %j that would swallow the next transform",
    (first) => {
      const objects = baseObjects();
      objects[2] = "<< /Type /Page /Parent 2 0 R /Contents [5 0 R 6 0 R] >>";
      objects[4] = pdfStream(first);
      objects.push(pdfStream("0.001 0 0 0.001 0 0 cm\n0 0 10000 10000 re f\nQ\n"));
      rejected(buildPdfFixture(objects).bytes, /content member boundary/);
    },
  );

  it("accepts the same transform only when an actual line ending terminates the comment", () => {
    const objects = baseObjects();
    objects[2] = "<< /Type /Page /Parent 2 0 R /Contents [5 0 R 6 0 R] >>";
    objects[4] = pdfStream("q %\n");
    objects.push(pdfStream("0.001 0 0 0.001 0 0 cm\n0 0 10000 10000 re f\nQ\n"));
    expect(inspectStaticPdf(buildPdfFixture(objects).bytes).paintAreaCharge).toBe(100);
  });

  it("does not invent a token separator between content stream members", () => {
    const objects = baseObjects();
    objects[2] = "<< /Type /Page /Parent 2 0 R /Contents [5 0 R 6 0 R] >>";
    objects[4] = pdfStream("q");
    objects.push(pdfStream("Q\n"));
    rejected(buildPdfFixture(objects).bytes, /content member boundary/);
  });

  it("decodes names before matching structural keys and resource names", () => {
    const objects = baseObjects();
    objects[0] = "<< /Ty#70e /Catal#6fg /P#61ges 2 0 R >>";
    objects[1] =
      "<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 300 200] /Resources << /Font << /F#31 4 0 R >> >> >>";
    expect(inspectStaticPdf(buildPdfFixture(objects).bytes).glyphs).toBe(5);
  });

  it("parses literal escapes, line continuation and hexadecimal text bytes", () => {
    const content = "BT /F1 12 Tf (A\\050B\\051\\134C\\040D) Tj (A\\\r\nB) Tj <4849> Tj ET";
    expect(inspectStaticPdf(staticPdfFixture({ content }).bytes).glyphs).toBe(12);
  });

  it("supports balanced sixteen-level graphics state without accepting a seventeenth", () => {
    const summary = inspectStaticPdf(
      staticPdfFixture({ content: "q ".repeat(16) + "Q ".repeat(16) }).bytes,
    );
    expect(summary.maximumGraphicsDepth).toBe(16);
    rejected(staticPdfFixture({ content: "q ".repeat(17) + "Q ".repeat(17) }).bytes, /nesting/);
  });

  it("counts the maximum glyph boundary rather than unique strings", () => {
    const content = "BT /F1 .1 Tf " + ("(" + "A".repeat(4096) + ") Tj ").repeat(16) + "ET";
    expect(inspectStaticPdf(staticPdfFixture({ content }).bytes).glyphs).toBe(65_536);
    rejected(
      staticPdfFixture({ content: content.replace("ET", "(B) Tj ET") }).bytes,
      /work budget/,
    );
  });

  it("charges repeated bytes even when all four passes refer to one stream", () => {
    const fixture = staticPdfFixture({ content: " ".repeat(128 * 1024 - 1) + "\n", repeats: 4 });
    expect(inspectStaticPdf(fixture.bytes)).toMatchObject({
      contentPasses: 4,
      contentBytesProcessed: 512 * 1024,
    });
  });

  it("allows exactly the document operator budget across four reused page streams", () => {
    const summary = inspectStaticPdf(
      staticPdfFixture({ content: "0 g\n".repeat(5000), pages: 4 }).bytes,
    );
    expect(summary.operators).toBe(20_000);
    expect(summary.pages.every((page) => page.operators === 5000)).toBe(true);
  });
});

describe("closed PDF syntax and cross-reference boundaries", () => {
  it.each(["1.2", "1.5", "1.7", "2.0"])("rejects undeclared PDF %s dialects", (version) => {
    rejected(staticPdfFixture({ version }).bytes, /header/);
  });

  it("rejects input over the byte limit before creating a hash", async () => {
    const spy = vi.spyOn(webcrypto.subtle, "digest");
    try {
      await expect(processStaticPublicPdf(new Uint8Array(L.bytes + 1))).rejects.toThrow(
        /input byte budget/,
      );
      expect(spy).not.toHaveBeenCalled();
    } finally {
      spy.mockRestore();
    }
  });

  it("rejects leading junk and missing or appended terminal data", () => {
    const fixture = staticPdfFixture();
    rejected(joinPdfBytes([pdfAscii("x"), fixture.bytes]), /header/);
    rejected(fixture.bytes.subarray(0, fixture.bytes.length - 7), /EOF/);
    rejected(joinPdfBytes([fixture.bytes, pdfAscii("% appended comment\n")]), /trailing/);
    rejected(joinPdfBytes([fixture.bytes, fixture.bytes]), /trailing/);
  });

  it("refuses a forged xref offset into an existing content stream", () => {
    const fixture = staticPdfFixture();
    const at = fixture.streamDataOffsets.get(5)!;
    const bytes = overwritePdfBytes(
      fixture.bytes,
      fixture.xrefEntryOffsets[5],
      String(at).padStart(10, "0"),
    );
    rejected(bytes, /physical object boundaries/);
  });

  it("refuses overlapping xref aliases and duplicate physical object identifiers", () => {
    const fixture = staticPdfFixture();
    rejected(
      overwritePdfBytes(
        fixture.bytes,
        fixture.xrefEntryOffsets[5],
        String(fixture.objectOffsets[4]).padStart(10, "0"),
      ),
      /physical object boundaries/,
    );
    rejected(overwritePdfBytes(fixture.bytes, fixture.objectOffsets[5], "4 0 obj"), /duplicate/);
  });

  it("requires canonical xref entries, generation zero, and an exact startxref", () => {
    const fixture = staticPdfFixture();
    rejected(overwritePdfBytes(fixture.bytes, fixture.xrefEntryOffsets[2], "x"), /cross-reference/);
    rejected(
      overwritePdfBytes(fixture.bytes, fixture.xrefEntryOffsets[2] + 17, "f"),
      /physical object boundaries/,
    );
    rejected(overwritePdfBytes(fixture.bytes, fixture.objectOffsets[5], "5 1 obj"), /integer/);
    rejected(
      replacePdfText(fixture.bytes, "startxref\n" + fixture.xrefOffset, "startxref\n0"),
      /startxref/,
    );
  });

  it.each(["/Prev 1", "/XRefStm 1", "/Encrypt 6 0 R"])(
    "refuses trailer revision/encryption feature %s",
    (trailerExtra) => {
      rejected(staticPdfFixture({ trailerExtra }).bytes, /dictionary feature/);
    },
  );

  it("does not accept an incremental revision after an otherwise valid first EOF", () => {
    const original = staticPdfFixture();
    const revision = pdfAscii(
      "6 0 obj\n<< /S /JavaScript /JS (marker) >>\nendobj\nxref\n6 1\n" +
        "0000000000 00000 n \ntrailer\n<< /Size 7 /Root 1 0 R /Prev " +
        original.xrefOffset +
        " >>\nstartxref\n0\n%%EOF",
    );
    rejected(joinPdfBytes([original.bytes, revision]), /trailing/);
  });

  it("detects duplicate names after hexadecimal name decoding", () => {
    rejected(
      staticPdfFixture({ catalogExtra: "/Ty#70e /Catalog" }).bytes,
      /duplicate dictionary key/,
    );
  });

  it.each(["/#GG 1", "/Bad#00 1", "/" + "N".repeat(65) + " 1"])(
    "rejects malformed or unbounded names",
    (catalogExtra) => {
      rejected(staticPdfFixture({ catalogExtra }).bytes, /name/);
    },
  );

  it.each([
    "/Filter /FlateDecode",
    "/Fi#6cter [/FlateDecode]",
    "/DecodeParms null",
    "/F (https://example.invalid/resource)",
    "/FFilter /FlateDecode",
    "/FDecodeParms null",
    "/Type /ObjStm",
    "/Type /XRef",
  ])("rejects stream feature before decoding: %s", (contentDictionary) => {
    rejected(
      staticPdfFixture({ contentDictionary, content: new Uint8Array([1, 2, 3]) }).bytes,
      /stream/,
    );
  });

  it("refuses a real high-expansion Flate payload without invoking a decoder", () => {
    const compressed = new Uint8Array(deflateSync(new Uint8Array(4 * 1024 * 1024)));
    expect(compressed.length).toBeLessThan(8192);
    rejected(
      staticPdfFixture({ content: compressed, contentDictionary: "/Filter /FlateDecode" }).bytes,
      /filtered/,
    );
  });

  it.each(["6 0 R", "-1", String(L.streamBytes + 1)])(
    "requires bounded direct stream length %s",
    (declaredLength) => {
      rejected(staticPdfFixture({ declaredLength }).bytes, /direct stream length/);
    },
  );

  it("checks exact stream length instead of searching for an endstream spelling", () => {
    rejected(staticPdfFixture({ content: "(endstream)", declaredLength: "5" }).bytes, /stream/);
    rejected(staticPdfFixture({ content: "(endstream)", declaredLength: "99999" }).bytes, /stream/);
  });

  it("enforces the aggregate raw stream limit before object-graph traversal", () => {
    const objects = baseObjects();
    objects.push(pdfStream(new Uint8Array(768 * 1024)));
    objects.push(pdfStream(new Uint8Array(768 * 1024 + 1)));
    rejected(buildPdfFixture(objects).bytes, /raw stream byte budget/);
  });

  it("bounds value depth, dictionary entries, array items and syntax node work", () => {
    rejected(
      staticPdfFixture({ catalogExtra: "/Bad " + "[".repeat(18) + "0" + "]".repeat(18) }).bytes,
      /nesting/,
    );
    rejected(
      staticPdfFixture({
        catalogExtra: Array.from({ length: 33 }, (_, index) => "/K" + index + " 0").join(" "),
      }).bytes,
      /dictionary entry/,
    );
    rejected(
      staticPdfFixture({ content: "BT /F1 1 Tf [" + "0 ".repeat(513) + "] TJ ET" }).bytes,
      /array item/,
    );
    rejected(
      staticPdfFixture({
        content: "BT /F1 1 Tf " + ("[" + "0 ".repeat(512) + "] TJ ").repeat(100) + "ET",
      }).bytes,
      /syntax node/,
    );
  });

  it("bounds decoded strings, cumulative string bytes, comments and token size", () => {
    rejected(
      staticPdfFixture({ content: "BT /F1 1 Tf (" + "a".repeat(4097) + ") Tj ET" }).bytes,
      /decoded string/,
    );
    const objects = baseObjects();
    objects.push("[" + ("(" + "a".repeat(4096) + ")").repeat(65) + "]");
    rejected(buildPdfFixture(objects).bytes, /decoded string/);
    rejected(
      staticPdfFixture({ content: "%" + "a".repeat(L.commentBytes + 1) }).bytes,
      /comment budget/,
    );
    rejected(staticPdfFixture({ content: "1".repeat(33) + " g" }).bytes, /token length/);
  });
});

describe("closed page and resource object graph", () => {
  it.each([
    "OpenAction",
    "AA",
    "Names",
    "AcroForm",
    "XFA",
    "Metadata",
    "Collection",
    "URI",
    "Perms",
    "OCProperties",
  ])("refuses catalog feature %s even with escaped key spelling", (key) => {
    const escaped = "#" + key.charCodeAt(0).toString(16) + key.slice(1);
    rejected(
      staticPdfFixture({ catalogExtra: "/" + escaped + " << /S /JavaScript /JS (marker) >>" })
        .bytes,
      /dictionary feature/,
    );
  });

  it.each(["Annots", "AA", "Metadata", "Thumb", "Trans", "Dur"])(
    "refuses page feature %s",
    (key) => {
      rejected(staticPdfFixture({ pageExtra: "/" + key + " []" }).bytes, /dictionary feature/);
    },
  );

  it.each([
    "<< /Type /Font /Subtype /Type3 /BaseFont /Helvetica >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Symbol >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /ZapfDingbats >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /FontDescriptor 6 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /ToUnicode 6 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding << /Differences [65 /A] >> >>",
  ])("refuses embedded/custom/unsupported font authority", (font) => {
    rejected(staticPdfFixture({ font }).bytes);
  });

  it.each(["/SMask 7 0 R", "/Mask [0 0]", "/Alternates []", "/OPI << >>", "/Metadata 7 0 R"])(
    "refuses image feature %s",
    (extra) => {
      rejected(
        staticPdfFixture({ image: { width: 1, height: 1, extra } }).bytes,
        /dictionary feature/,
      );
    },
  );

  it("checks image byte count, dimension, colour space and bit depth", () => {
    rejected(
      staticPdfFixture({ image: { width: 2, height: 2, bytes: new Uint8Array(11) } }).bytes,
      /byte count/,
    );
    rejected(staticPdfFixture({ image: { width: 2049, height: 1, channels: 1 } }).bytes, /integer/);
    const fixture = staticPdfFixture({ image: { width: 1, height: 1 } });
    rejected(replacePdfText(fixture.bytes, "/BitsPerComponent 8", "/BitsPerComponent 1"));
    rejected(replacePdfText(fixture.bytes, "/DeviceRGB", "/DeviceCMY"));
  });

  it("rejects unreachable objects and objects reused in conflicting roles", () => {
    rejected(
      staticPdfFixture({ extraObjects: ["<< /S /JavaScript /JS (hidden) >>"] }).bytes,
      /unreachable/,
    );
    rejected(staticPdfFixture({ resources: "1 0 R" }).bytes, /conflicting/);
    const fixture = staticPdfFixture();
    rejected(replacePdfText(fixture.bytes, "/Contents 5 0 R", "/Contents 4 0 R"), /conflicting/);
  });

  it("rejects repeated page references, cycles, wrong parents and wrong counts", () => {
    const repeated = buildPdfFixture([
      "<< /Type /Catalog /Pages 2 0 R >>",
      "<< /Type /Pages /Kids [3 0 R 3 0 R] /Count 2 /MediaBox [0 0 10 10] >>",
      "<< /Type /Page /Parent 2 0 R >>",
    ]);
    rejected(repeated.bytes, /repeated child/);
    rejected(
      buildPdfFixture([
        "<< /Type /Catalog /Pages 2 0 R >>",
        "<< /Type /Pages /Kids [2 0 R] /Count 1 >>",
      ]).bytes,
      /cycle/,
    );
    const fixture = staticPdfFixture();
    rejected(replacePdfText(fixture.bytes, "/Parent 2 0 R", "/Parent 1 0 R"), /parent/);
    rejected(replacePdfText(fixture.bytes, "/Count 1", "/Count 2"), /count mismatch/);
  });

  it("bounds page count and inherited geometry", () => {
    rejected(staticPdfFixture({ pages: 21 }).bytes, /integer|page count/);
    rejected(staticPdfFixture({ pageExtra: "/MediaBox [0 0 1441 200]" }).bytes, /geometry/);
    rejected(staticPdfFixture({ pageExtra: "/MediaBox [-1 0 300 200]" }).bytes, /geometry/);
    rejected(staticPdfFixture({ pageExtra: "/Rotate 45" }).bytes, /rotation/);
  });

  it("keeps document information out of receipts and rejects active metadata keys", async () => {
    const objects = baseObjects();
    objects.push("<< /Title (Private author marker) /Author (Another marker) >>");
    const fixture = buildPdfFixture(objects, { trailerExtra: "/Info 6 0 R" });
    const result = await processStaticPublicPdf(fixture.bytes);
    expect(JSON.stringify(result.receipt)).not.toContain("marker");
    objects[5] = "<< /JS (Private author marker) >>";
    rejected(buildPdfFixture(objects, { trailerExtra: "/Info 6 0 R" }).bytes, /dictionary feature/);
  });
});

describe("work is charged for every content execution", () => {
  it.each(["BI", "W", "W*", "gs", "sh", "BDC", "EMC", "SCN", "BX", "EX"])(
    "refuses unimplemented content operator %s",
    (operator) => {
      rejected(staticPdfFixture({ content: operator }).bytes, /operator/);
    },
  );

  it.each(["Q", "q", "BT BT ET ET", "ET", "0 0 m", "BT (A) Tj ET", "1 2", "1 g g"])(
    "refuses incomplete or unbalanced graphics program %s",
    (content) => {
      rejected(staticPdfFixture({ content }).bytes);
    },
  );

  it("refuses dash expansion, clipped text, unknown resources, and non-ASCII glyphs", () => {
    rejected(staticPdfFixture({ content: "[.00001] 0 d" }).bytes, /solid dash/);
    rejected(staticPdfFixture({ content: "BT /F1 12 Tf 7 Tr (A) Tj ET" }).bytes);
    rejected(staticPdfFixture({ content: "BT /F2 12 Tf (A) Tj ET" }).bytes, /font/);
    rejected(staticPdfFixture({ content: "/Missing Do" }).bytes, /image resource/);
    rejected(staticPdfFixture({ content: "BT /F1 12 Tf <FF> Tj ET" }).bytes, /ASCII/);
  });

  it("bounds matrix amplification and font transforms before painting", () => {
    rejected(staticPdfFixture({ content: "2 0 0 2 0 0 cm ".repeat(7) }).bytes, /matrix/);
    rejected(staticPdfFixture({ content: "1 0 0 1 16000 0 cm ".repeat(63) }).bytes, /matrix/);
    rejected(staticPdfFixture({ content: "BT /F1 129 Tf (A) Tj ET" }).bytes, /font/);
    rejected(staticPdfFixture({ content: "BT /F1 12 Tf 0 Tz (A) Tj ET" }).bytes, /scale/);
  });

  it("rejects repeated page operators beyond the per-page and global bounds", () => {
    rejected(staticPdfFixture({ content: "0 g\n".repeat(5001) }).bytes, /work budget/);
    rejected(staticPdfFixture({ content: "0 g\n".repeat(5000), pages: 5 }).bytes, /work budget/);
  });

  it("charges glyphs every time the same content reference is executed", () => {
    const content = "BT /F1 .1 Tf " + ("(" + "A".repeat(4096) + ") Tj ").repeat(8) + "ET";
    rejected(staticPdfFixture({ content, pages: 3 }).bytes, /work budget/);
  });

  it("bounds one path, per-page path work, and repeated document path work", () => {
    rejected(
      staticPdfFixture({ content: "0 0 m " + "1 1 l ".repeat(512) + "S" }).bytes,
      /path complexity/,
    );
    const curve = "0 0 m 1 1 2 2 3 3 c S\n";
    rejected(staticPdfFixture({ content: curve.repeat(1100) }).bytes, /work budget/);
    rejected(staticPdfFixture({ content: curve.repeat(900), pages: 5 }).bytes, /work budget/);
  });

  it("charges the same million-pixel raw image on every draw", () => {
    const fixture = staticPdfFixture({
      image: { width: 1000, height: 1000, channels: 1 },
      content: "/Im1 Do ".repeat(5),
    });
    rejected(fixture.bytes, /work budget/);
  });

  it("bounds image draw count and large draw areas independently of unique pixels", () => {
    rejected(
      staticPdfFixture({ image: { width: 1, height: 1 }, content: "/Im1 Do ".repeat(257) }).bytes,
      /work budget/,
    );
    const draw = "q 64 64 64 63 0 0 cm /Im1 Do Q ";
    rejected(
      staticPdfFixture({ image: { width: 1, height: 1 }, content: draw.repeat(247) }).bytes,
      /work budget/,
    );
  });

  it("bounds repeated full-page paint even when operator and path counts are modest", () => {
    rejected(staticPdfFixture({ content: "0 0 300 200 re f ".repeat(534) }).bytes, /work budget/);
  });

  it.each(["B", "B*", "b", "b*"])(
    "charges both stages of the %s fill-and-stroke operator",
    (operator) => {
      const rectangle = "20 20 40 30 re ";
      const combined = inspectStaticPdf(staticPdfFixture({ content: rectangle + operator }).bytes);
      const separate = inspectStaticPdf(
        staticPdfFixture({ content: rectangle + "f " + rectangle + "S" }).bytes,
      );
      expect(combined.paintAreaCharge).toBe(separate.paintAreaCharge);
      expect(combined.paintAreaCharge).toBeGreaterThan(1200);
    },
  );

  it("charges both text rendering stages in mode 2", () => {
    const cost = (mode: number) =>
      inspectStaticPdf(
        staticPdfFixture({
          content: "BT /F1 12 Tf 1 0 0 1 20 80 Tm " + mode + " Tr (A) Tj ET",
        }).bytes,
      ).paintAreaCharge;
    expect(cost(2)).toBeGreaterThanOrEqual(cost(0) + cost(1));
  });

  it("allows seven large combined paints and rejects eight beyond the global work limit", () => {
    const shape = "0 0 1440 1440 re B ";
    const pageExtra = "/MediaBox [0 0 1440 1440]";
    const accepted = inspectStaticPdf(
      staticPdfFixture({ pageExtra, content: shape.repeat(7) }).bytes,
    );
    expect(accepted.paintAreaCharge).toBe(7 * 2 * 1440 * 1440);
    rejected(staticPdfFixture({ pageExtra, content: shape.repeat(8) }).bytes, /work budget/);
  });

  it("charges a 100-point downscaled zero-width hairline at least one device pixel wide", () => {
    const content = "q .01 0 0 .01 10 10 cm 0 w 1 M 0 100 m 10000 100 l S Q";
    const summary = inspectStaticPdf(staticPdfFixture({ content }).bytes);
    expect(summary.paintAreaCharge).toBe(101);
    expect(summary.paintAreaCharge).toBeGreaterThanOrEqual(100);
  });

  it("preserves conservative ordinary-stroke charges after the hairline floor", () => {
    const cost = (width: number) =>
      inspectStaticPdf(
        staticPdfFixture({
          content: width + " w 1 M 20 50 m 120 50 l S",
        }).bytes,
      ).paintAreaCharge;
    expect(cost(1)).toBe(144);
    expect(cost(2)).toBe(291);
  });

  it("charges content byte and pass limits on repeated references", () => {
    rejected(
      staticPdfFixture({ content: " ".repeat(128 * 1024 - 1) + "\n", repeats: 5 }).bytes,
      /processed content/,
    );
    rejected(staticPdfFixture({ content: "", repeats: 8, pages: 20 }).bytes, /processed content/);
    rejected(staticPdfFixture({ content: "", repeats: 9 }).bytes, /content pass/);
  });
});

describe("processor receipt and isolated bytes", () => {
  it("hashes and returns the exact snapshot despite caller mutation during hashing", async () => {
    const source = staticPdfFixture().bytes;
    const original = new Uint8Array(source);
    const pending = processStaticPublicPdf(source);
    source.fill(0);
    const result = await pending;
    expect(result.bytes).toEqual(original);
    expect(result.bytes).not.toBe(source);
    expect(result.receipt).toMatchObject({
      profile: STATIC_PDF_PROFILE,
      mime: "application/pdf",
      bytes: original.length,
      sha256: createHash("sha256").update(original).digest("hex"),
    });
  });

  it("rejects inconsistent summary totals and invented security/metadata fields", async () => {
    const { receipt } = await processStaticPublicPdf(staticPdfFixture().bytes);
    expect(staticPdfReceiptSchema.safeParse({ ...receipt, antivirus: "passed" }).success).toBe(
      false,
    );
    expect(
      staticPdfSummarySchema.safeParse({ ...receipt.summary, glyphs: receipt.summary.glyphs + 1 })
        .success,
    ).toBe(false);
    expect(staticPdfSummarySchema.safeParse({ ...receipt.summary, pageCount: 2 }).success).toBe(
      false,
    );
    expect(staticPdfReceiptSchema.safeParse({ ...receipt, sha256: "not-a-digest" }).success).toBe(
      false,
    );
  });

  it("never fetches authored external resources or reflects authored values in errors", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const marker = "https://example.invalid/private-token-marker";
    try {
      await expect(
        processStaticPublicPdf(
          staticPdfFixture({ contentDictionary: "/F (" + marker + ")" }).bytes,
        ),
      ).rejects.toThrow(
        "Unsupported static PDF: filtered or external stream is outside the profile",
      );
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
