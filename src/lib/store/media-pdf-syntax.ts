import { STATIC_PDF_LIMITS as L, rejectStaticPdf as fail } from "./media-pdf-profile";

export type PdfName = { kind: "name"; value: string };
export type PdfString = { kind: "string"; bytes: Uint8Array };
export type PdfRef = { kind: "ref"; id: number; generation: 0 };
export type PdfArray = { kind: "array"; items: PdfValue[] };
export type PdfDict = { kind: "dict"; entries: Map<string, PdfValue> };
export type PdfValue = number | boolean | null | PdfName | PdfString | PdfRef | PdfArray | PdfDict;
export type PdfStream = { kind: "stream"; dictionary: PdfDict; bytes: Uint8Array };
export type PdfObject = { id: number; offset: number; end: number; value: PdfValue | PdfStream };
export type PdfSyntaxBudget = {
  nodes: number;
  stringBytes: number;
  commentBytes: number;
  streamBytes: number;
};
export type PdfFile = {
  version: "1.3" | "1.4";
  objects: Map<number, PdfObject>;
  trailer: PdfDict;
  budget: PdfSyntaxBudget;
};

export const isSpace = (byte: number | undefined) =>
  byte === 0 || byte === 9 || byte === 10 || byte === 12 || byte === 13 || byte === 32;
const isDelimiter = (byte: number | undefined) =>
  byte === undefined ||
  isSpace(byte) ||
  byte === 40 ||
  byte === 41 ||
  byte === 60 ||
  byte === 62 ||
  byte === 91 ||
  byte === 93 ||
  byte === 47 ||
  byte === 37;
const isDigit = (byte: number | undefined) => byte !== undefined && byte >= 48 && byte <= 57;
const hexValue = (byte: number | undefined): number => {
  if (byte !== undefined && byte >= 48 && byte <= 57) return byte - 48;
  if (byte !== undefined && byte >= 65 && byte <= 70) return byte - 55;
  if (byte !== undefined && byte >= 97 && byte <= 102) return byte - 87;
  return -1;
};
export const hasKind = <K extends "name" | "string" | "ref" | "array" | "dict" | "stream">(
  value: PdfValue | PdfStream | undefined,
  kind: K,
): value is Extract<PdfValue | PdfStream, { kind: K }> =>
  value !== null && typeof value === "object" && value.kind === kind;

export function closedKeys(dictionary: PdfDict, allowed: readonly string[]): void {
  for (const key of dictionary.entries.keys()) {
    if (!allowed.includes(key)) fail("dictionary feature is outside the profile");
  }
}

/** A byte lexer/value parser. No PDF token is identified with a file-wide search. */
export class PdfReader {
  position = 0;
  constructor(
    readonly bytes: Uint8Array,
    readonly budget: PdfSyntaxBudget,
  ) {}

  skip(): void {
    while (this.position < this.bytes.length) {
      if (isSpace(this.bytes[this.position])) {
        this.position++;
      } else if (this.bytes[this.position] === 37) {
        while (
          this.position < this.bytes.length &&
          this.bytes[this.position] !== 10 &&
          this.bytes[this.position] !== 13
        ) {
          if (++this.budget.commentBytes > L.commentBytes) fail("comment budget exceeded");
          this.position++;
        }
      } else {
        break;
      }
    }
  }

  matches(word: string): boolean {
    if (this.position + word.length > this.bytes.length) return false;
    for (let index = 0; index < word.length; index++) {
      if (this.bytes[this.position + index] !== word.charCodeAt(index)) return false;
    }
    return isDelimiter(this.bytes[this.position + word.length]);
  }

  expect(word: string): void {
    this.skip();
    if (!this.matches(word)) fail("unexpected syntax token");
    this.position += word.length;
  }

  word(): string {
    this.skip();
    const start = this.position;
    while (!isDelimiter(this.bytes[this.position])) {
      if (this.position - start >= 32) fail("token length exceeded");
      this.position++;
    }
    if (start === this.position) fail("missing syntax token");
    let result = "";
    for (let index = start; index < this.position; index++) {
      const byte = this.bytes[index];
      if (byte < 33 || byte > 126) fail("non-ASCII syntax token");
      result += String.fromCharCode(byte);
    }
    return result;
  }

  unsigned(max: number): number {
    const token = this.word();
    if (!/^(0|[1-9][0-9]*)$/.test(token)) fail("canonical unsigned integer required");
    const number = Number(token);
    if (!Number.isSafeInteger(number) || number > max) fail("integer bound exceeded");
    return number;
  }

  lineEnd(): void {
    if (this.bytes[this.position] === 13) {
      this.position++;
      if (this.bytes[this.position] === 10) this.position++;
    } else if (this.bytes[this.position] === 10) {
      this.position++;
    } else {
      fail("line ending required");
    }
  }

  private node(): void {
    if (++this.budget.nodes > L.syntaxNodes) fail("syntax node budget exceeded");
  }

  private name(): PdfName {
    this.position++;
    let value = "";
    while (!isDelimiter(this.bytes[this.position])) {
      let byte = this.bytes[this.position++];
      if (byte === 35) {
        const high = hexValue(this.bytes[this.position++]);
        const low = hexValue(this.bytes[this.position++]);
        if (high < 0 || low < 0) fail("malformed name escape");
        byte = high * 16 + low;
      }
      if (byte < 33 || byte > 126) fail("unsupported name byte");
      if (value.length >= L.nameBytes) fail("name byte budget exceeded");
      value += String.fromCharCode(byte);
    }
    if (value.length === 0) fail("empty name is outside the profile");
    return { kind: "name", value };
  }

  private stringByte(bytes: number[], byte: number): void {
    if (bytes.length >= L.stringBytes || ++this.budget.stringBytes > L.allStringBytes) {
      fail("decoded string budget exceeded");
    }
    bytes.push(byte);
  }

  private literalString(): PdfString {
    this.position++;
    const bytes: number[] = [];
    let nesting = 1;
    while (this.position < this.bytes.length) {
      let byte = this.bytes[this.position++];
      if (byte === 40) {
        if (++nesting > L.depth) fail("string nesting exceeded");
      } else if (byte === 41) {
        if (--nesting === 0) return { kind: "string", bytes: new Uint8Array(bytes) };
      } else if (byte === 92) {
        if (this.position >= this.bytes.length) fail("unterminated string escape");
        byte = this.bytes[this.position++];
        if (byte === 13 || byte === 10) {
          if (byte === 13 && this.bytes[this.position] === 10) this.position++;
          continue;
        }
        const escapes: Record<number, number> = { 110: 10, 114: 13, 116: 9, 98: 8, 102: 12 };
        if (byte >= 48 && byte <= 55) {
          let value = byte - 48;
          for (let count = 1; count < 3; count++) {
            const next = this.bytes[this.position];
            if (next < 48 || next > 55) break;
            value = value * 8 + next - 48;
            this.position++;
          }
          byte = value & 255;
        } else {
          byte = escapes[byte] ?? byte;
        }
        this.stringByte(bytes, byte);
        continue;
      } else if (byte === 13) {
        if (this.bytes[this.position] === 10) this.position++;
        byte = 10;
      }
      this.stringByte(bytes, byte);
    }
    return fail("unterminated literal string");
  }

  private hexString(): PdfString {
    this.position++;
    const bytes: number[] = [];
    let high = -1;
    while (this.position < this.bytes.length) {
      const byte = this.bytes[this.position++];
      if (byte === 62) {
        if (high >= 0) this.stringByte(bytes, high * 16);
        return { kind: "string", bytes: new Uint8Array(bytes) };
      }
      if (isSpace(byte)) continue;
      const digit = hexValue(byte);
      if (digit < 0) fail("invalid hexadecimal string");
      if (high < 0) high = digit;
      else {
        this.stringByte(bytes, high * 16 + digit);
        high = -1;
      }
    }
    return fail("unterminated hexadecimal string");
  }

  value(depth = 0, allowReferences = true): PdfValue {
    if (depth > L.depth) fail("value nesting exceeded");
    this.skip();
    this.node();
    const byte = this.bytes[this.position];
    if (byte === 47) return this.name();
    if (byte === 40) return this.literalString();
    if (byte === 60 && this.bytes[this.position + 1] !== 60) return this.hexString();
    if (byte === 91) {
      this.position++;
      const items: PdfValue[] = [];
      this.skip();
      while (this.bytes[this.position] !== 93) {
        if (items.length >= L.arrayItems) fail("array item budget exceeded");
        items.push(this.value(depth + 1, allowReferences));
        this.skip();
      }
      this.position++;
      return { kind: "array", items };
    }
    if (byte === 60 && this.bytes[this.position + 1] === 60) {
      this.position += 2;
      const entries = new Map<string, PdfValue>();
      this.skip();
      while (!(this.bytes[this.position] === 62 && this.bytes[this.position + 1] === 62)) {
        if (entries.size >= L.dictionaryEntries) fail("dictionary entry budget exceeded");
        if (this.bytes[this.position] !== 47) fail("dictionary key must be a name");
        this.node();
        const key = this.name().value;
        // Check the decoded spelling, including #xx escapes, before any insertion.
        if (entries.has(key)) fail("duplicate dictionary key");
        entries.set(key, this.value(depth + 1, allowReferences));
        this.skip();
      }
      this.position += 2;
      return { kind: "dict", entries };
    }
    const token = this.word();
    if (token === "true") return true;
    if (token === "false") return false;
    if (token === "null") return null;
    if (!/^[+-]?(?:[0-9]+(?:\.[0-9]*)?|\.[0-9]+)$/.test(token)) fail("invalid value token");
    const number = Number(token);
    if (!Number.isFinite(number) || Math.abs(number) > 16_777_216) fail("numeric value exceeded");
    if (allowReferences && /^(0|[1-9][0-9]*)$/.test(token)) {
      const checkpoint = this.position;
      const commentCheckpoint = this.budget.commentBytes;
      this.skip();
      if (isDigit(this.bytes[this.position])) {
        const generation = this.word();
        this.skip();
        if (/^(0|[1-9][0-9]*)$/.test(generation) && this.matches("R")) {
          this.position++;
          if (number < 1 || number > L.objects || generation !== "0") {
            fail("unsupported indirect reference");
          }
          return { kind: "ref", id: number, generation: 0 };
        }
      }
      this.position = checkpoint;
      this.budget.commentBytes = commentCheckpoint;
    }
    return number;
  }
}

function directStreamLength(dictionary: PdfDict): number {
  for (const key of ["Filter", "DecodeParms", "F", "FFilter", "FDecodeParms"]) {
    if (dictionary.entries.has(key)) fail("filtered or external stream is outside the profile");
  }
  const type = dictionary.entries.get("Type");
  if (hasKind(type, "name") && (type.value === "ObjStm" || type.value === "XRef")) {
    fail("compressed object and cross-reference streams are outside the profile");
  }
  const length = dictionary.entries.get("Length");
  if (
    typeof length !== "number" ||
    !Number.isInteger(length) ||
    length < 0 ||
    length > L.streamBytes
  ) {
    fail("bounded direct stream length required");
  }
  return length;
}

function xrefEntry(reader: PdfReader): { offset: number; generation: number; used: boolean } {
  const start = reader.position;
  if (start + 20 > reader.bytes.length) fail("truncated cross-reference entry");
  let offset = 0;
  let generation = 0;
  for (let index = 0; index < 10; index++) {
    const byte = reader.bytes[start + index];
    if (!isDigit(byte)) fail("malformed cross-reference offset");
    offset = offset * 10 + byte - 48;
  }
  for (let index = 11; index < 16; index++) {
    const byte = reader.bytes[start + index];
    if (!isDigit(byte)) fail("malformed cross-reference generation");
    generation = generation * 10 + byte - 48;
  }
  const flag = reader.bytes[start + 17];
  const end1 = reader.bytes[start + 18];
  const end2 = reader.bytes[start + 19];
  if (
    reader.bytes[start + 10] !== 32 ||
    reader.bytes[start + 16] !== 32 ||
    (flag !== 102 && flag !== 110) ||
    !((end1 === 32 && (end2 === 10 || end2 === 13)) || (end1 === 13 && end2 === 10))
  ) {
    fail("malformed cross-reference entry");
  }
  reader.position += 20;
  return { offset, generation, used: flag === 110 };
}

/**
 * Physically parses every object first. The xref must exactly match that unique,
 * non-overlapping sequence; offsets into strings or stream data cannot be used.
 */
export function parseStaticPdf(bytes: Uint8Array): PdfFile {
  if (bytes.length === 0 || bytes.length > L.bytes) fail("input byte budget exceeded");
  const budget: PdfSyntaxBudget = { nodes: 0, stringBytes: 0, commentBytes: 0, streamBytes: 0 };
  const reader = new PdfReader(bytes, budget);
  let header = "";
  for (let index = 0; index < 8; index++) header += String.fromCharCode(bytes[index] ?? 0);
  if (header !== "%PDF-1.3" && header !== "%PDF-1.4") fail("PDF 1.3 or 1.4 header required");
  reader.position = 8;
  reader.lineEnd();
  const objects = new Map<number, PdfObject>();
  reader.skip();
  while (!reader.matches("xref")) {
    if (objects.size >= L.objects) fail("object budget exceeded");
    const offset = reader.position;
    const id = reader.unsigned(L.objects);
    if (id === 0 || objects.has(id)) fail("duplicate or invalid object identifier");
    if (reader.unsigned(0) !== 0) fail("generation zero required");
    reader.expect("obj");
    let value: PdfValue | PdfStream = reader.value();
    reader.skip();
    if (hasKind(value, "dict") && reader.matches("stream")) {
      const dictionary = value;
      const length = directStreamLength(dictionary);
      if (budget.streamBytes + length > L.allStreamBytes) fail("raw stream byte budget exceeded");
      reader.position += 6;
      reader.lineEnd();
      const start = reader.position;
      const end = start + length;
      if (end > bytes.length) fail("stream extends beyond input");
      budget.streamBytes += length;
      // No decode, search, allocation or parsing of stream bytes happens here.
      value = { kind: "stream", dictionary, bytes: bytes.subarray(start, end) };
      reader.position = end;
      if (bytes[reader.position] === 10 || bytes[reader.position] === 13) reader.lineEnd();
      else if (end === start || (bytes[end - 1] !== 10 && bytes[end - 1] !== 13)) {
        fail("stream terminator line ending required");
      }
      if (!reader.matches("endstream")) fail("stream length does not match its terminator");
      reader.position += 9;
    }
    reader.expect("endobj");
    objects.set(id, { id, offset, end: reader.position, value });
    reader.skip();
  }
  if (objects.size === 0) fail("empty object graph");
  const xrefOffset = reader.position;
  reader.position += 4;
  reader.lineEnd();
  if (reader.unsigned(0) !== 0) fail("one zero-based xref subsection required");
  const size = reader.unsigned(L.objects + 1);
  if (size !== objects.size + 1) fail("cross-reference size mismatch");
  while (reader.bytes[reader.position] === 32 || reader.bytes[reader.position] === 9)
    reader.position++;
  reader.lineEnd();
  for (let id = 0; id < size; id++) {
    const entry = xrefEntry(reader);
    if (id === 0) {
      if (entry.offset !== 0 || entry.generation !== 65535 || entry.used)
        fail("invalid free xref entry");
    } else if (!entry.used || entry.generation !== 0 || entry.offset !== objects.get(id)?.offset) {
      fail("cross-reference does not match physical object boundaries");
    }
  }
  reader.expect("trailer");
  const trailer = reader.value();
  if (!hasKind(trailer, "dict")) fail("trailer dictionary required");
  closedKeys(trailer, ["Size", "Root", "Info", "ID"]);
  if (trailer.entries.get("Size") !== size || !hasKind(trailer.entries.get("Root"), "ref")) {
    fail("invalid trailer identity");
  }
  const info = trailer.entries.get("Info");
  if (info !== undefined && !hasKind(info, "ref")) fail("indirect info dictionary required");
  const identifiers = trailer.entries.get("ID");
  if (
    identifiers !== undefined &&
    (!hasKind(identifiers, "array") ||
      identifiers.items.length !== 2 ||
      identifiers.items.some((item) => !hasKind(item, "string") || item.bytes.length !== 16))
  ) {
    fail("unsupported file identifier");
  }
  reader.expect("startxref");
  if (reader.unsigned(bytes.length) !== xrefOffset) fail("startxref does not match the xref table");
  // Comments are not skipped here: a prior %%EOF or appended revision is never
  // silently ignored by a backwards search for a later trailer.
  while (isSpace(bytes[reader.position])) reader.position++;
  if (!reader.matches("%%EOF")) fail("single terminal EOF marker required");
  reader.position += 5;
  while (isSpace(bytes[reader.position])) reader.position++;
  if (reader.position !== bytes.length)
    fail("trailing data or incremental revisions are outside the profile");
  return { version: header === "%PDF-1.3" ? "1.3" : "1.4", objects, trailer, budget };
}
