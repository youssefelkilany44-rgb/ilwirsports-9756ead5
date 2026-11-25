import { z } from "zod";

/**
 * Deliberately limited static PDF profile, not a general PDF validator or an
 * antivirus verdict. Only PDF 1.3/1.4, classic xref, generation zero, one revision,
 * unfiltered streams, the twelve Latin standard fonts and raw 8-bit Gray/RGB
 * images are supported. Text is printable ASCII; dash patterns, clipping,
 * annotations, forms, external resources and embedded fonts are unsupported.
 * Nonfinal nonempty /Contents members must end in CR/LF, and an operand cannot
 * cross a member boundary. Graphics/text state may continue across members.
 * This module does not enable public document ingestion.
 */
export const STATIC_PDF_PROFILE = "ilwir-pdf-static-v1" as const;

export const STATIC_PDF_LIMITS = Object.freeze({
  bytes: 2 * 1024 * 1024,
  objects: 512,
  pages: 20,
  depth: 16,
  syntaxNodes: 50_000,
  dictionaryEntries: 32,
  arrayItems: 512,
  nameBytes: 64,
  stringBytes: 4096,
  allStringBytes: 256 * 1024,
  commentBytes: 64 * 1024,
  streamBytes: 1024 * 1024,
  allStreamBytes: 1536 * 1024,
  contentStreamBytes: 256 * 1024,
  contentBytesProcessed: 512 * 1024,
  contentPasses: 128,
  contentPassesPerPage: 8,
  operators: 20_000,
  operatorsPerPage: 5000,
  glyphs: 65_536,
  pathSegments: 16_384,
  pathSegmentsPerPage: 4096,
  pathSegmentsPerPaint: 512,
  fonts: 16,
  images: 16,
  imageDimension: 2048,
  imagePixels: 1_000_000,
  imageDraws: 256,
  imageDrawPixelCharge: 4_000_000,
  paintAreaCharge: 32_000_000,
  graphicsDepth: 16,
  pagePoints: 1440,
  coordinate: 16_384,
  transformedCoordinate: 1_000_000,
  matrixCoefficient: 64,
  fontSize: 128,
  decompressedBytes: 0,
});

export const STATIC_PDF_FONTS = Object.freeze([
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
] as const);

export const STATIC_PDF_OPERATORS = Object.freeze([
  "q",
  "Q",
  "cm",
  "w",
  "J",
  "j",
  "M",
  "d",
  "g",
  "G",
  "rg",
  "RG",
  "k",
  "K",
  "m",
  "l",
  "c",
  "v",
  "y",
  "h",
  "re",
  "S",
  "s",
  "f",
  "f*",
  "B",
  "B*",
  "b",
  "b*",
  "n",
  "BT",
  "ET",
  "Tf",
  "Tm",
  "Td",
  "TD",
  "T*",
  "Tc",
  "Tw",
  "Tz",
  "TL",
  "Tr",
  "Ts",
  "Tj",
  "TJ",
  "'",
  '"',
  "Do",
] as const);

const count = (max: number) => z.number().int().min(0).max(max);

export const staticPdfPageSummarySchema = z
  .object({
    widthPt: z.number().finite().positive().max(STATIC_PDF_LIMITS.pagePoints),
    heightPt: z.number().finite().positive().max(STATIC_PDF_LIMITS.pagePoints),
    rotation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]),
    operators: count(STATIC_PDF_LIMITS.operatorsPerPage),
    glyphs: count(STATIC_PDF_LIMITS.glyphs),
    pathSegments: count(STATIC_PDF_LIMITS.pathSegmentsPerPage),
    imageDraws: count(STATIC_PDF_LIMITS.imageDraws),
    imageDrawPixelCharge: count(STATIC_PDF_LIMITS.imageDrawPixelCharge),
    // Conservative work charge in square PDF points at 72 dpi; not measured memory.
    paintAreaCharge: count(STATIC_PDF_LIMITS.paintAreaCharge),
  })
  .strict();

export const staticPdfSummarySchema = z
  .object({
    policyVersion: z.literal(1),
    pdfVersion: z.enum(["1.3", "1.4"]),
    pageCount: z.number().int().min(1).max(STATIC_PDF_LIMITS.pages),
    objectCount: z.number().int().min(1).max(STATIC_PDF_LIMITS.objects),
    syntaxNodes: z.number().int().min(1).max(STATIC_PDF_LIMITS.syntaxNodes),
    rawStreamBytes: count(STATIC_PDF_LIMITS.allStreamBytes),
    contentBytesProcessed: count(STATIC_PDF_LIMITS.contentBytesProcessed),
    contentPasses: count(STATIC_PDF_LIMITS.contentPasses),
    fontCount: count(STATIC_PDF_LIMITS.fonts),
    imageCount: count(STATIC_PDF_LIMITS.images),
    imagePixels: count(STATIC_PDF_LIMITS.imagePixels),
    operators: count(STATIC_PDF_LIMITS.operators),
    glyphs: count(STATIC_PDF_LIMITS.glyphs),
    pathSegments: count(STATIC_PDF_LIMITS.pathSegments),
    imageDraws: count(STATIC_PDF_LIMITS.imageDraws),
    imageDrawPixelCharge: count(STATIC_PDF_LIMITS.imageDrawPixelCharge),
    paintAreaCharge: count(STATIC_PDF_LIMITS.paintAreaCharge),
    maximumGraphicsDepth: count(STATIC_PDF_LIMITS.graphicsDepth),
    decompressedBytes: z.literal(0),
    pages: z.array(staticPdfPageSummarySchema).min(1).max(STATIC_PDF_LIMITS.pages),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.pageCount !== value.pages.length) {
      context.addIssue({ code: "custom", message: "Page count mismatch" });
    }
    for (const key of [
      "operators",
      "glyphs",
      "pathSegments",
      "imageDraws",
      "imageDrawPixelCharge",
      "paintAreaCharge",
    ] as const) {
      if (value[key] !== value.pages.reduce((sum, page) => sum + page[key], 0)) {
        context.addIssue({ code: "custom", message: "Page work total mismatch", path: [key] });
      }
    }
  });

export const staticPdfReceiptSchema = z
  .object({
    profile: z.literal(STATIC_PDF_PROFILE),
    mime: z.literal("application/pdf"),
    bytes: z.number().int().positive().max(STATIC_PDF_LIMITS.bytes),
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
    summary: staticPdfSummarySchema,
  })
  .strict();

export type StaticPdfPageSummary = z.infer<typeof staticPdfPageSummarySchema>;
export type StaticPdfSummary = z.infer<typeof staticPdfSummarySchema>;
export type StaticPdfReceipt = z.infer<typeof staticPdfReceiptSchema>;

/** Pass static policy text only: never include authored PDF data in an error. */
export function rejectStaticPdf(message: string): never {
  throw new Error("Unsupported static PDF: " + message);
}
