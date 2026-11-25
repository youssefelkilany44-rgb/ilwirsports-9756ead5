/** Generated fixtures: real byte offsets and a real classic xref, never a mock parser. */
export type PdfFixtureStream = { dictionary: string; bytes: Uint8Array; declaredLength?: string };
export type PdfFixtureObject = string | PdfFixtureStream;
export type PdfFixture = {
  bytes: Uint8Array;
  objectOffsets: number[];
  streamDataOffsets: Map<number, number>;
  xrefOffset: number;
  xrefEntryOffsets: number[];
};

export function pdfAscii(text: string): Uint8Array {
  const result = new Uint8Array(text.length);
  for (let index = 0; index < text.length; index++) {
    const value = text.charCodeAt(index);
    if (value > 255) throw new Error("Fixture must use explicit PDF byte encodings");
    result[index] = value;
  }
  return result;
}

export function joinPdfBytes(parts: readonly Uint8Array[]): Uint8Array {
  const result = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

export function pdfStream(
  content: string | Uint8Array,
  dictionary = "",
  declaredLength?: string,
): PdfFixtureStream {
  return {
    bytes: typeof content === "string" ? pdfAscii(content) : content,
    dictionary,
    declaredLength,
  };
}

export function buildPdfFixture(
  objects: readonly PdfFixtureObject[],
  options: { version?: string; trailerExtra?: string; xrefEol?: "\n" | "\r\n" | "\r" } = {},
): PdfFixture {
  const parts = [pdfAscii("%PDF-" + (options.version ?? "1.4") + "\n%\xe2\xe3\xcf\xd3\n")];
  let size = parts[0].length;
  const objectOffsets = [0];
  const streamDataOffsets = new Map<number, number>();
  const add = (bytes: Uint8Array): void => {
    parts.push(bytes);
    size += bytes.length;
  };
  objects.forEach((body, index) => {
    const id = index + 1;
    objectOffsets.push(size);
    add(pdfAscii(id + " 0 obj\n"));
    if (typeof body === "string") {
      add(pdfAscii(body));
    } else {
      add(
        pdfAscii(
          "<< " +
            body.dictionary +
            " /Length " +
            (body.declaredLength ?? String(body.bytes.length)) +
            " >>\nstream\n",
        ),
      );
      streamDataOffsets.set(id, size);
      add(body.bytes);
      add(pdfAscii("\nendstream"));
    }
    add(pdfAscii("\nendobj\n"));
  });
  const xrefOffset = size;
  const eol = options.xrefEol ?? "\n";
  const entryEnd = eol === "\r\n" ? eol : " " + eol;
  add(pdfAscii("xref" + eol + "0 " + (objects.length + 1) + eol));
  const xrefEntryOffsets: number[] = [];
  for (let id = 0; id <= objects.length; id++) {
    xrefEntryOffsets.push(size);
    add(
      pdfAscii(
        String(objectOffsets[id]).padStart(10, "0") +
          (id === 0 ? " 65535 f" : " 00000 n") +
          entryEnd,
      ),
    );
  }
  add(
    pdfAscii(
      "trailer\n<< /Size " +
        (objects.length + 1) +
        " /Root 1 0 R " +
        (options.trailerExtra ?? "") +
        " >>\nstartxref\n" +
        xrefOffset +
        "\n%%EOF\n",
    ),
  );
  return {
    bytes: joinPdfBytes(parts),
    objectOffsets,
    streamDataOffsets,
    xrefOffset,
    xrefEntryOffsets,
  };
}

export type StaticPdfFixtureOptions = {
  content?: string | Uint8Array;
  pages?: number;
  repeats?: number;
  version?: string;
  xrefEol?: "\n" | "\r\n" | "\r";
  catalogExtra?: string;
  treeExtra?: string;
  pageExtra?: string;
  resourceExtra?: string;
  resources?: string;
  font?: string;
  contentDictionary?: string;
  declaredLength?: string;
  trailerExtra?: string;
  extraObjects?: PdfFixtureObject[];
  image?: {
    width: number;
    height: number;
    channels?: 1 | 3;
    bytes?: Uint8Array;
    extra?: string;
  };
};

export function staticPdfFixture(options: StaticPdfFixtureOptions = {}): PdfFixture {
  const pageCount = options.pages ?? 1;
  const fontId = pageCount + 3;
  const contentId = pageCount + 4;
  const imageId = pageCount + 5;
  const kids = Array.from({ length: pageCount }, (_, index) => index + 3 + " 0 R").join(" ");
  const resourceValue =
    options.resources ??
    "<< /Font << /F1 " +
      fontId +
      " 0 R >> " +
      (options.image ? "/XObject << /Im1 " + imageId + " 0 R >> " : "") +
      (options.resourceExtra ?? "") +
      " >>";
  const objects: PdfFixtureObject[] = [
    "<< /Type /Catalog /Pages 2 0 R " + (options.catalogExtra ?? "") + " >>",
    "<< /Type /Pages /Kids [" +
      kids +
      "] /Count " +
      pageCount +
      " /MediaBox [0 0 300 200] /Resources " +
      resourceValue +
      " " +
      (options.treeExtra ?? "") +
      " >>",
  ];
  const repeats = options.repeats ?? 1;
  const contents =
    repeats === 1
      ? contentId + " 0 R"
      : "[" + Array.from({ length: repeats }, () => contentId + " 0 R").join(" ") + "]";
  for (let page = 0; page < pageCount; page++) {
    objects.push(
      "<< /Type /Page /Parent 2 0 R /Contents " +
        contents +
        " " +
        (options.pageExtra ?? "") +
        " >>",
    );
  }
  objects.push(options.font ?? "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  objects.push(
    pdfStream(
      options.content ?? "BT /F1 12 Tf 20 80 Td (Static PDF) Tj ET\n",
      options.contentDictionary,
      options.declaredLength,
    ),
  );
  if (options.image) {
    const image = options.image;
    const channels = image.channels ?? 3;
    const pixels = image.bytes ?? new Uint8Array(image.width * image.height * channels).fill(127);
    objects.push(
      pdfStream(
        pixels,
        "/Type /XObject /Subtype /Image /Width " +
          image.width +
          " /Height " +
          image.height +
          " /ColorSpace /" +
          (channels === 3 ? "DeviceRGB" : "DeviceGray") +
          " /BitsPerComponent 8 " +
          (image.extra ?? ""),
      ),
    );
  }
  objects.push(...(options.extraObjects ?? []));
  return buildPdfFixture(objects, options);
}

export function replacePdfText(bytes: Uint8Array, before: string, after: string): Uint8Array {
  const pattern = pdfAscii(before);
  let at = -1;
  outer: for (let index = 0; index <= bytes.length - pattern.length; index++) {
    for (let part = 0; part < pattern.length; part++) {
      if (bytes[index + part] !== pattern[part]) continue outer;
    }
    if (at !== -1) throw new Error("Fixture replacement is ambiguous");
    at = index;
  }
  if (at === -1) throw new Error("Fixture replacement target is missing");
  return joinPdfBytes([
    bytes.subarray(0, at),
    pdfAscii(after),
    bytes.subarray(at + pattern.length),
  ]);
}

export function overwritePdfBytes(bytes: Uint8Array, at: number, value: string): Uint8Array {
  const result = new Uint8Array(bytes);
  result.set(pdfAscii(value), at);
  return result;
}
