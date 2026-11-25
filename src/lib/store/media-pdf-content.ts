import {
  STATIC_PDF_LIMITS as L,
  STATIC_PDF_OPERATORS,
  rejectStaticPdf as fail,
  type StaticPdfPageSummary,
} from "./media-pdf-profile";
import { PdfReader, hasKind, type PdfSyntaxBudget, type PdfValue } from "./media-pdf-syntax";

type Matrix = readonly [number, number, number, number, number, number];
type Point = readonly [number, number];
type Bounds = [number, number, number, number];
type WorkKey =
  | "operators"
  | "glyphs"
  | "pathSegments"
  | "imageDraws"
  | "imageDrawPixelCharge"
  | "paintAreaCharge";
export type PdfWorkBudget = Record<WorkKey, number> & {
  maximumGraphicsDepth: number;
  contentPasses: number;
  contentBytesProcessed: number;
};
export type PdfResources = {
  fonts: ReadonlySet<string>;
  images: ReadonlyMap<string, { pixels: number }>;
};
type Graphics = {
  matrix: Matrix;
  lineWidth: number;
  miter: number;
  font: string | null;
  fontSize: number;
  charSpace: number;
  wordSpace: number;
  horizontalScale: number;
  leading: number;
  rise: number;
  renderMode: number;
};
const identity = (): Matrix => [1, 0, 0, 1, 0, 0];
const operators = new Set<string>(STATIC_PDF_OPERATORS);

function numbers(values: PdfValue[], length: number, max: number = L.coordinate): number[] {
  if (values.length !== length) fail("operator operand count mismatch");
  return values.map((value) => {
    if (typeof value !== "number" || !Number.isFinite(value) || Math.abs(value) > max) {
      fail("bounded numeric operand required");
    }
    return value;
  });
}

function point(matrix: Matrix, x: number, y: number): Point {
  const result: Point = [
    matrix[0] * x + matrix[2] * y + matrix[4],
    matrix[1] * x + matrix[3] * y + matrix[5],
  ];
  if (
    result.some((value) => !Number.isFinite(value) || Math.abs(value) > L.transformedCoordinate)
  ) {
    fail("transformed coordinate budget exceeded");
  }
  return result;
}

function checkedMatrix(
  values: readonly number[],
  translationLimit: number = L.transformedCoordinate,
): Matrix {
  if (
    values.length !== 6 ||
    values.some(
      (value, index) =>
        !Number.isFinite(value) ||
        Math.abs(value) > (index < 4 ? L.matrixCoefficient : translationLimit),
    )
  ) {
    fail("matrix budget exceeded");
  }
  return [values[0], values[1], values[2], values[3], values[4], values[5]];
}

function compose(current: Matrix, next: Matrix): Matrix {
  const [a, b, c, d, e, f] = current;
  const [g, h, i, j, k, l] = next;
  return checkedMatrix([
    a * g + c * h,
    b * g + d * h,
    a * i + c * j,
    b * i + d * j,
    a * k + c * l + e,
    b * k + d * l + f,
  ]);
}

function transformedBounds(matrix: Matrix, x1: number, y1: number, x2: number, y2: number): Bounds {
  const corners = [
    point(matrix, x1, y1),
    point(matrix, x1, y2),
    point(matrix, x2, y1),
    point(matrix, x2, y2),
  ];
  return [
    Math.min(...corners.map((corner) => corner[0])),
    Math.min(...corners.map((corner) => corner[1])),
    Math.max(...corners.map((corner) => corner[0])),
    Math.max(...corners.map((corner) => corner[1])),
  ];
}

/**
 * Interprets a closed, static content language. It does not rasterize. Each pass
 * through a reused content stream, glyph show, image draw and path is charged.
 * Paint charges are conservative 72-dpi work units, not a promise about the
 * memory or CPU of an arbitrary downstream PDF renderer at arbitrary scale.
 */
export function inspectStaticPdfPage(
  streams: readonly Uint8Array[],
  resources: PdfResources,
  page: StaticPdfPageSummary,
  syntax: PdfSyntaxBudget,
  work: PdfWorkBudget,
): void {
  let state: Graphics = {
    matrix: identity(),
    lineWidth: 1,
    miter: 10,
    font: null,
    fontSize: 0,
    charSpace: 0,
    wordSpace: 0,
    horizontalScale: 1,
    leading: 0,
    rise: 0,
    renderMode: 0,
  };
  const stack: Graphics[] = [];
  let inText = false;
  let lineMatrix = identity();
  // A conservative interval is used instead of pretending to know exact font
  // advances. Every supported standard Latin glyph fits within two em units.
  let advanceMin = 0;
  let advanceMax = 0;
  let pathBounds: Bounds | null = null;
  let pathSegments = 0;
  let currentPoint: Point | null = null;
  let subpathStart: Point | null = null;
  let currentOpen = false;
  let openSubpaths = 0;

  const charge = (key: WorkKey, amount: number): void => {
    const pageLimit =
      key === "operators"
        ? L.operatorsPerPage
        : key === "pathSegments"
          ? L.pathSegmentsPerPage
          : L[key];
    if (
      !Number.isSafeInteger(amount) ||
      amount < 0 ||
      page[key] + amount > pageLimit ||
      work[key] + amount > L[key]
    ) {
      fail("page or document work budget exceeded");
    }
    page[key] += amount;
    work[key] += amount;
  };
  const clippedArea = (bounds: Bounds, expansion = 0): number =>
    Math.ceil(
      Math.max(
        0,
        Math.min(page.widthPt, bounds[2] + expansion) - Math.max(0, bounds[0] - expansion),
      ) *
        Math.max(
          0,
          Math.min(page.heightPt, bounds[3] + expansion) - Math.max(0, bounds[1] - expansion),
        ),
    );
  const strokeExpansion = (): number =>
    // A zero-width/downscaled hairline still occupies a device pixel at 72 dpi.
    // Retain the earlier conservative user-space floor, then floor after CTM.
    (Math.max(1, Math.max(1, state.lineWidth) * Math.hypot(...state.matrix.slice(0, 4))) *
      state.miter) /
    2;
  const outsideText = (): void => {
    if (inText) fail("operator is not allowed in a text object");
  };
  const insideText = (): void => {
    if (!inText) fail("text operator requires a text object");
  };
  const clearPathRequired = (): void => {
    if (pathSegments !== 0) fail("path must be terminated before this operator");
  };
  const addSegments = (amount: number): void => {
    if (pathSegments + amount > L.pathSegmentsPerPaint) fail("path complexity budget exceeded");
    charge("pathSegments", amount);
    pathSegments += amount;
  };
  const addPoint = (value: Point): void => {
    if (pathBounds === null) pathBounds = [value[0], value[1], value[0], value[1]];
    else {
      pathBounds[0] = Math.min(pathBounds[0], value[0]);
      pathBounds[1] = Math.min(pathBounds[1], value[1]);
      pathBounds[2] = Math.max(pathBounds[2], value[0]);
      pathBounds[3] = Math.max(pathBounds[3], value[1]);
    }
  };
  const requireCurrentPoint = (): void => {
    if (currentPoint === null || subpathStart === null)
      fail("path continuation has no current point");
    if (!currentOpen) {
      currentOpen = true;
      openSubpaths++;
    }
  };
  const closeCurrent = (): void => {
    if (currentPoint === null || subpathStart === null) fail("path close has no current point");
    if (currentOpen) {
      addSegments(1);
      currentOpen = false;
      openSubpaths--;
    }
    currentPoint = subpathStart;
  };
  const clearPath = (): void => {
    pathBounds = null;
    pathSegments = 0;
    currentPoint = null;
    subpathStart = null;
    currentOpen = false;
    openSubpaths = 0;
  };
  const setTextLine = (matrix: Matrix): void => {
    lineMatrix = matrix;
    advanceMin = 0;
    advanceMax = 0;
  };
  const moveTextLine = (x: number, y: number): void =>
    setTextLine(compose(lineMatrix, [1, 0, 0, 1, x, y]));
  const spacing = (value: number): number => {
    if (Math.abs(value) > 32) fail("text spacing budget exceeded");
    return value;
  };
  const checkTextRange = (low: number, high: number): void => {
    const matrix = compose(state.matrix, lineMatrix);
    transformedBounds(
      matrix,
      low - 2 * state.fontSize * state.horizontalScale,
      state.rise - 2 * state.fontSize,
      high + 2 * state.fontSize * state.horizontalScale,
      state.rise + 2 * state.fontSize,
    );
  };
  const show = (value: PdfValue): void => {
    if (!hasKind(value, "string")) fail("text show requires a string");
    if (state.font === null || !resources.fonts.has(state.font) || state.fontSize <= 0) {
      fail("text show requires a supported font");
    }
    let spaces = 0;
    for (const byte of value.bytes) {
      if (byte < 32 || byte > 126) fail("only printable Latin ASCII text is supported");
      if (byte === 32) spaces++;
    }
    const glyphs = value.bytes.length;
    charge("glyphs", glyphs);
    const shift = (glyphs * state.charSpace + spaces * state.wordSpace) * state.horizontalScale;
    const nextMin = advanceMin + shift;
    const nextMax = advanceMax + shift + glyphs * 2 * state.fontSize * state.horizontalScale;
    checkTextRange(Math.min(advanceMin, nextMin), Math.max(advanceMax, nextMax));
    advanceMin = nextMin;
    advanceMax = nextMax;
    const matrix = compose(state.matrix, lineMatrix);
    const width = 4 * state.fontSize * state.horizontalScale;
    const height = 4 * state.fontSize;
    const expansion = state.renderMode === 0 ? 0 : strokeExpansion() * 2;
    const glyphArea = Math.ceil(
      Math.min(
        page.widthPt,
        Math.abs(matrix[0]) * width + Math.abs(matrix[2]) * height + expansion,
      ) *
        Math.min(
          page.heightPt,
          Math.abs(matrix[1]) * width + Math.abs(matrix[3]) * height + expansion,
        ),
    );
    // Mode 2 performs both fill and stroke. Using the expanded area for both
    // stages is deliberately conservative and never less than their sum.
    charge("paintAreaCharge", glyphs * glyphArea * (state.renderMode === 2 ? 2 : 1));
  };

  const execute = (operator: string, args: PdfValue[]): void => {
    if (!operators.has(operator)) fail("content operator is outside the profile");
    charge("operators", 1);
    switch (operator) {
      case "q":
        numbers(args, 0);
        outsideText();
        clearPathRequired();
        if (stack.length >= L.graphicsDepth) fail("graphics state nesting exceeded");
        stack.push({ ...state });
        work.maximumGraphicsDepth = Math.max(work.maximumGraphicsDepth, stack.length);
        return;
      case "Q":
        numbers(args, 0);
        outsideText();
        clearPathRequired();
        if (stack.length === 0) fail("unbalanced graphics state restore");
        state = stack.pop()!;
        return;
      case "cm":
        outsideText();
        clearPathRequired();
        state.matrix = compose(state.matrix, checkedMatrix(numbers(args, 6), L.coordinate));
        return;
      case "w": {
        const [width] = numbers(args, 1, 64);
        if (width < 0) fail("negative line width");
        state.lineWidth = width;
        return;
      }
      case "J":
      case "j": {
        const [style] = numbers(args, 1, 2);
        if (!Number.isInteger(style) || style < 0) fail("invalid line style");
        return;
      }
      case "M": {
        const [miter] = numbers(args, 1, 10);
        if (miter < 1) fail("invalid miter limit");
        state.miter = miter;
        return;
      }
      case "d": {
        if (
          args.length !== 2 ||
          !hasKind(args[0], "array") ||
          args[0].items.length !== 0 ||
          args[1] !== 0
        )
          fail("only a solid dash reset is supported");
        // A short authored pattern can expand into huge numbers of drawn dashes.
        // Until that expansion has its own bound, only the solid reset is allowed.
        return;
      }
      case "g":
      case "G":
      case "rg":
      case "RG":
      case "k":
      case "K": {
        const length = operator.toLowerCase() === "g" ? 1 : operator.toLowerCase() === "rg" ? 3 : 4;
        if (numbers(args, length, 1).some((value) => value < 0)) fail("invalid device colour");
        return;
      }
      case "m": {
        outsideText();
        const [x, y] = numbers(args, 2);
        addSegments(1);
        currentPoint = point(state.matrix, x, y);
        subpathStart = currentPoint;
        currentOpen = true;
        openSubpaths++;
        addPoint(currentPoint);
        return;
      }
      case "l": {
        outsideText();
        requireCurrentPoint();
        const [x, y] = numbers(args, 2);
        addSegments(1);
        currentPoint = point(state.matrix, x, y);
        addPoint(currentPoint);
        return;
      }
      case "c":
      case "v":
      case "y": {
        outsideText();
        requireCurrentPoint();
        const values = numbers(args, operator === "c" ? 6 : 4);
        addSegments(3);
        for (let index = 0; index < values.length; index += 2) {
          currentPoint = point(state.matrix, values[index], values[index + 1]);
          addPoint(currentPoint);
        }
        return;
      }
      case "h":
        numbers(args, 0);
        outsideText();
        closeCurrent();
        return;
      case "re": {
        outsideText();
        const [x, y, width, height] = numbers(args, 4);
        addSegments(4);
        for (const [a, b] of [
          [x, y],
          [x + width, y],
          [x + width, y + height],
          [x, y + height],
        ]) {
          addPoint(point(state.matrix, a, b));
        }
        currentPoint = point(state.matrix, x, y);
        subpathStart = currentPoint;
        currentOpen = false;
        return;
      }
      case "n":
        numbers(args, 0);
        outsideText();
        clearPath();
        return;
      case "S":
      case "s":
      case "f":
      case "f*":
      case "B":
      case "B*":
      case "b":
      case "b*": {
        numbers(args, 0);
        outsideText();
        if (pathBounds === null) fail("paint requires a constructed path");
        if (operator === "s" || operator === "b" || operator === "b*") closeCurrent();
        const fill = operator !== "S" && operator !== "s";
        const stroke = operator !== "f" && operator !== "f*";
        if (fill && openSubpaths > 0) addSegments(openSubpaths);
        if (fill) charge("paintAreaCharge", clippedArea(pathBounds));
        if (stroke) charge("paintAreaCharge", clippedArea(pathBounds, strokeExpansion()));
        clearPath();
        return;
      }
      case "BT":
        numbers(args, 0);
        outsideText();
        clearPathRequired();
        inText = true;
        setTextLine(identity());
        return;
      case "ET":
        numbers(args, 0);
        insideText();
        inText = false;
        return;
      case "Tf": {
        insideText();
        if (
          args.length !== 2 ||
          !hasKind(args[0], "name") ||
          !resources.fonts.has(args[0].value) ||
          typeof args[1] !== "number" ||
          args[1] <= 0 ||
          args[1] > L.fontSize
        )
          fail("unsupported font selection");
        state.font = args[0].value;
        state.fontSize = args[1];
        return;
      }
      case "Tm":
        insideText();
        setTextLine(checkedMatrix(numbers(args, 6), L.coordinate));
        return;
      case "Td":
      case "TD": {
        insideText();
        const [x, y] = numbers(args, 2);
        if (operator === "TD") {
          if (Math.abs(y) > L.pagePoints) fail("text leading exceeded");
          state.leading = -y;
        }
        moveTextLine(x, y);
        return;
      }
      case "T*":
        numbers(args, 0);
        insideText();
        moveTextLine(0, -state.leading);
        return;
      case "Tc":
      case "Tw": {
        insideText();
        const [value] = numbers(args, 1);
        if (operator === "Tc") state.charSpace = spacing(value);
        else state.wordSpace = spacing(value);
        return;
      }
      case "Tz": {
        insideText();
        const [value] = numbers(args, 1, 200);
        if (value < 10) fail("horizontal text scale exceeded");
        state.horizontalScale = value / 100;
        return;
      }
      case "TL":
      case "Ts": {
        insideText();
        const [value] = numbers(args, 1, L.pagePoints);
        if (operator === "TL") state.leading = value;
        else state.rise = value;
        return;
      }
      case "Tr": {
        insideText();
        const [value] = numbers(args, 1, 2);
        if (value < 0 || !Number.isInteger(value)) fail("unsupported text rendering mode");
        state.renderMode = value;
        return;
      }
      case "Tj":
      case "'":
        insideText();
        if (args.length !== 1) fail("text operand count mismatch");
        if (operator === "'") moveTextLine(0, -state.leading);
        show(args[0]);
        return;
      case '"': {
        insideText();
        if (args.length !== 3) fail("text operand count mismatch");
        const [word, character] = numbers(args.slice(0, 2), 2);
        state.wordSpace = spacing(word);
        state.charSpace = spacing(character);
        moveTextLine(0, -state.leading);
        show(args[2]);
        return;
      }
      case "TJ": {
        insideText();
        if (args.length !== 1 || !hasKind(args[0], "array")) fail("text adjustment array required");
        if (state.font === null || state.fontSize <= 0)
          fail("text adjustment requires a supported font");
        for (const item of args[0].items) {
          if (typeof item === "number") {
            const [value] = numbers([item], 1);
            const shift = (-value * state.fontSize * state.horizontalScale) / 1000;
            advanceMin += shift;
            advanceMax += shift;
            checkTextRange(advanceMin, advanceMax);
          } else {
            show(item);
          }
        }
        return;
      }
      case "Do": {
        outsideText();
        clearPathRequired();
        if (args.length !== 1 || !hasKind(args[0], "name")) fail("image resource name required");
        const resource = resources.images.get(args[0].value);
        if (!resource) fail("unsupported image resource");
        const area = clippedArea(transformedBounds(state.matrix, 0, 0, 1, 1));
        charge("imageDraws", 1);
        charge("imageDrawPixelCharge", Math.max(resource.pixels, area));
        charge("paintAreaCharge", area);
        return;
      }
      default:
        fail("content operator is outside the profile");
    }
  };

  if (streams.length > L.contentPassesPerPage) fail("page content pass budget exceeded");
  for (let member = 0; member < streams.length; member++) {
    const bytes = streams[member];
    // PDF arrays concatenate their original decoded content. Do not introduce a
    // synthetic EOL: that would inspect different bytes from the returned PDF.
    // The restricted profile instead requires an actual lexer-safe boundary.
    if (
      member < streams.length - 1 &&
      bytes.length > 0 &&
      bytes[bytes.length - 1] !== 10 &&
      bytes[bytes.length - 1] !== 13
    ) {
      fail("content member boundary requires an actual line ending");
    }
    if (
      bytes.length > L.contentStreamBytes ||
      work.contentBytesProcessed + bytes.length > L.contentBytesProcessed ||
      work.contentPasses + 1 > L.contentPasses
    )
      fail("processed content budget exceeded");
    work.contentBytesProcessed += bytes.length;
    work.contentPasses++;
    const reader = new PdfReader(bytes, syntax);
    let args: PdfValue[] = [];
    reader.skip();
    while (reader.position < bytes.length) {
      const byte = bytes[reader.position];
      const operand =
        byte === 47 ||
        byte === 40 ||
        byte === 60 ||
        byte === 91 ||
        byte === 43 ||
        byte === 45 ||
        byte === 46 ||
        (byte >= 48 && byte <= 57);
      if (operand) {
        if (args.length >= 16) fail("operand stack budget exceeded");
        args.push(reader.value(0, false));
      } else {
        const operator = reader.word();
        execute(operator, args);
        args = [];
      }
      reader.skip();
    }
    if (args.length !== 0) fail("content stream ends with unfinished operands");
  }
  if (inText || stack.length !== 0 || pathSegments !== 0) fail("page graphics are not balanced");
}
