import {
  STATIC_PDF_FONTS,
  STATIC_PDF_LIMITS as L,
  rejectStaticPdf as fail,
  staticPdfSummarySchema,
  type StaticPdfPageSummary,
  type StaticPdfSummary,
} from "./media-pdf-profile";
import { inspectStaticPdfPage, type PdfResources, type PdfWorkBudget } from "./media-pdf-content";
import {
  closedKeys,
  hasKind,
  parseStaticPdf,
  type PdfDict,
  type PdfRef,
  type PdfStream,
  type PdfValue,
} from "./media-pdf-syntax";

const standardFonts = new Set<string>(STATIC_PDF_FONTS);
const blankResources = (): PdfResources => ({ fonts: new Set(), images: new Map() });
type PageGeometry = { width: number; height: number; rotation: 0 | 90 | 180 | 270 };
type InheritedPage = {
  box?: Pick<PageGeometry, "width" | "height">;
  rotation: PageGeometry["rotation"];
  resources: PdfResources;
};

function reference(value: PdfValue | undefined): PdfRef {
  if (!hasKind(value, "ref")) fail("indirect object reference required");
  return value;
}

function integer(value: PdfValue | undefined, minimum: number, maximum: number): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < minimum || value > maximum) {
    fail("bounded direct integer required");
  }
  return value;
}

function named(value: PdfValue | undefined, expected: string): void {
  if (!hasKind(value, "name") || value.value !== expected) fail("unsupported object type");
}

function mediaBox(value: PdfValue): Pick<PageGeometry, "width" | "height"> {
  if (!hasKind(value, "array") || value.items.length !== 4) fail("direct page box required");
  const [x, y, width, height] = value.items;
  if (
    x !== 0 ||
    y !== 0 ||
    typeof width !== "number" ||
    typeof height !== "number" ||
    width <= 0 ||
    height <= 0 ||
    width > L.pagePoints ||
    height > L.pagePoints
  ) {
    fail("page geometry is outside the profile");
  }
  return { width, height };
}

/** Synchronous, bounded parser/object-graph inspection; no I/O or decompressor. */
export function inspectStaticPdf(bytes: Uint8Array): StaticPdfSummary {
  const file = parseStaticPdf(bytes);
  const roles = new Map<number, string>();
  const visitedPages = new Set<number>();
  const fonts = new Set<number>();
  const images = new Map<number, { pixels: number }>();
  const resourceCache = new WeakMap<PdfDict, PdfResources>();
  let imagePixels = 0;
  const pages: StaticPdfPageSummary[] = [];
  const work: PdfWorkBudget = {
    operators: 0,
    glyphs: 0,
    pathSegments: 0,
    imageDraws: 0,
    imageDrawPixelCharge: 0,
    paintAreaCharge: 0,
    maximumGraphicsDepth: 0,
    contentBytesProcessed: 0,
    contentPasses: 0,
  };

  const object = (ref: PdfRef, role: string): PdfValue | PdfStream => {
    const existing = roles.get(ref.id);
    if (existing !== undefined && existing !== role)
      fail("object has conflicting structural roles");
    const value = file.objects.get(ref.id)?.value;
    if (value === undefined) fail("unresolved indirect object");
    roles.set(ref.id, role);
    return value;
  };
  const dictionary = (value: PdfValue | undefined, role: string): PdfDict => {
    const resolved = hasKind(value, "ref") ? object(value, role) : value;
    if (!hasKind(resolved, "dict")) fail("dictionary required for this structural role");
    return resolved;
  };
  const font = (value: PdfValue): void => {
    const ref = reference(value);
    const entry = dictionary(ref, "font");
    closedKeys(entry, ["Type", "Subtype", "BaseFont", "Encoding"]);
    named(entry.entries.get("Type"), "Font");
    named(entry.entries.get("Subtype"), "Type1");
    const base = entry.entries.get("BaseFont");
    if (!hasKind(base, "name") || !standardFonts.has(base.value))
      fail("only standard Latin Type1 fonts are supported");
    const encoding = entry.entries.get("Encoding");
    if (encoding !== undefined) named(encoding, "WinAnsiEncoding");
    fonts.add(ref.id);
    if (fonts.size > L.fonts) fail("font count exceeded");
  };
  const image = (value: PdfValue): { pixels: number } => {
    const ref = reference(value);
    const entry = object(ref, "image");
    if (!hasKind(entry, "stream")) fail("raw image stream required");
    const cached = images.get(ref.id);
    if (cached) return cached;
    const properties = entry.dictionary;
    closedKeys(properties, [
      "Type",
      "Subtype",
      "Width",
      "Height",
      "ColorSpace",
      "BitsPerComponent",
      "Length",
    ]);
    named(properties.entries.get("Type"), "XObject");
    named(properties.entries.get("Subtype"), "Image");
    const width = integer(properties.entries.get("Width"), 1, L.imageDimension);
    const height = integer(properties.entries.get("Height"), 1, L.imageDimension);
    if (properties.entries.get("BitsPerComponent") !== 8)
      fail("only eight-bit raw images are supported");
    const colour = properties.entries.get("ColorSpace");
    if (
      !hasKind(colour, "name") ||
      (colour.value !== "DeviceGray" && colour.value !== "DeviceRGB")
    ) {
      fail("only DeviceGray or DeviceRGB images are supported");
    }
    const pixels = width * height;
    const expectedBytes = pixels * (colour.value === "DeviceGray" ? 1 : 3);
    if (expectedBytes !== entry.bytes.length) fail("raw image byte count mismatch");
    if (images.size >= L.images || imagePixels + pixels > L.imagePixels)
      fail("raw image resource budget exceeded");
    const result = { pixels };
    images.set(ref.id, result);
    imagePixels += pixels;
    return result;
  };
  const resources = (value: PdfValue): PdfResources => {
    const entry = dictionary(value, "resources");
    const cached = resourceCache.get(entry);
    if (cached) return cached;
    closedKeys(entry, ["Font", "XObject", "ProcSet"]);
    const fontNames = new Set<string>();
    const imageNames = new Map<string, { pixels: number }>();
    const fontMap = entry.entries.get("Font");
    if (fontMap !== undefined) {
      for (const [name, candidate] of dictionary(fontMap, "font-map").entries) {
        font(candidate);
        fontNames.add(name);
      }
    }
    const imageMap = entry.entries.get("XObject");
    if (imageMap !== undefined) {
      for (const [name, candidate] of dictionary(imageMap, "image-map").entries) {
        imageNames.set(name, image(candidate));
      }
    }
    const procSet = entry.entries.get("ProcSet");
    if (procSet !== undefined) {
      if (
        !hasKind(procSet, "array") ||
        procSet.items.length > 4 ||
        procSet.items.some(
          (item) =>
            !hasKind(item, "name") || !["PDF", "Text", "ImageB", "ImageC"].includes(item.value),
        )
      ) {
        fail("unsupported procedure set");
      }
    }
    const result = { fonts: fontNames, images: imageNames };
    resourceCache.set(entry, result);
    return result;
  };
  const content = (value: PdfValue): Uint8Array => {
    const entry = object(reference(value), "content");
    if (!hasKind(entry, "stream")) fail("page content stream required");
    closedKeys(entry.dictionary, ["Length"]);
    if (entry.bytes.length > L.contentStreamBytes) fail("content stream byte budget exceeded");
    return entry.bytes;
  };
  const visit = (
    ref: PdfRef,
    parent: number | null,
    inherited: InheritedPage,
    depth: number,
  ): number => {
    if (depth > L.depth || visitedPages.has(ref.id))
      fail("page tree depth, cycle or repeated child rejected");
    visitedPages.add(ref.id);
    const entry = dictionary(ref, "page-tree");
    const type = entry.entries.get("Type");
    if (
      !hasKind(type, "name") ||
      (type.value !== "Page" && type.value !== "Pages") ||
      (parent === null && type.value !== "Pages")
    )
      fail("invalid page tree node");
    closedKeys(
      entry,
      type.value === "Pages"
        ? ["Type", "Parent", "Kids", "Count", "MediaBox", "Resources", "Rotate"]
        : ["Type", "Parent", "MediaBox", "Resources", "Contents", "Rotate"],
    );
    const parentValue = entry.entries.get("Parent");
    if (
      parent === null
        ? parentValue !== undefined
        : !hasKind(parentValue, "ref") || parentValue.id !== parent
    ) {
      fail("page parent relationship mismatch");
    }
    const current: InheritedPage = { ...inherited };
    const box = entry.entries.get("MediaBox");
    if (box !== undefined) current.box = mediaBox(box);
    const resourceValue = entry.entries.get("Resources");
    if (resourceValue !== undefined) current.resources = resources(resourceValue);
    const rotation = entry.entries.get("Rotate");
    if (rotation !== undefined) {
      if (rotation !== 0 && rotation !== 90 && rotation !== 180 && rotation !== 270)
        fail("unsupported page rotation");
      current.rotation = rotation;
    }
    if (type.value === "Pages") {
      const children = entry.entries.get("Kids");
      const expected = integer(entry.entries.get("Count"), 1, L.pages);
      if (!hasKind(children, "array") || children.items.length === 0)
        fail("page tree children required");
      let actual = 0;
      for (const child of children.items)
        actual += visit(reference(child), ref.id, current, depth + 1);
      if (expected !== actual) fail("page tree count mismatch");
      return actual;
    }
    if (pages.length >= L.pages || current.box === undefined)
      fail("page count or inherited geometry rejected");
    const contentValue = entry.entries.get("Contents");
    let streams: Uint8Array[] = [];
    if (contentValue !== undefined) {
      if (hasKind(contentValue, "array")) {
        if (contentValue.items.length > L.contentPassesPerPage)
          fail("page content pass budget exceeded");
        streams = contentValue.items.map(content);
      } else {
        streams = [content(contentValue)];
      }
    }
    const page: StaticPdfPageSummary = {
      widthPt: current.box.width,
      heightPt: current.box.height,
      rotation: current.rotation,
      operators: 0,
      glyphs: 0,
      pathSegments: 0,
      imageDraws: 0,
      imageDrawPixelCharge: 0,
      paintAreaCharge: 0,
    };
    inspectStaticPdfPage(streams, current.resources, page, file.budget, work);
    pages.push(page);
    return 1;
  };

  const catalog = dictionary(reference(file.trailer.entries.get("Root")), "catalog");
  closedKeys(catalog, ["Type", "Pages"]);
  named(catalog.entries.get("Type"), "Catalog");
  visit(
    reference(catalog.entries.get("Pages")),
    null,
    { rotation: 0, resources: blankResources() },
    0,
  );
  const infoRef = file.trailer.entries.get("Info");
  if (infoRef !== undefined) {
    const info = dictionary(infoRef, "info");
    closedKeys(info, [
      "Title",
      "Author",
      "Subject",
      "Keywords",
      "Creator",
      "Producer",
      "CreationDate",
      "ModDate",
    ]);
    for (const value of info.entries.values()) {
      if (!hasKind(value, "string") || value.bytes.some((byte) => byte < 32 || byte > 126)) {
        fail("unsupported document information value");
      }
    }
  }
  if (roles.size !== file.objects.size) fail("unreachable objects are outside the profile");
  return staticPdfSummarySchema.parse({
    policyVersion: 1,
    pdfVersion: file.version,
    pageCount: pages.length,
    objectCount: file.objects.size,
    syntaxNodes: file.budget.nodes,
    rawStreamBytes: file.budget.streamBytes,
    ...work,
    fontCount: fonts.size,
    imageCount: images.size,
    imagePixels,
    decompressedBytes: 0,
    pages,
  });
}
