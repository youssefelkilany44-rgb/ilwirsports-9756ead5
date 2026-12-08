export type ProductSpec = { label: string; value: string };

export type ProductCopySections = {
  summary: string;
  specs: ProductSpec[];
  features: string[];
  hasStructuredContent: boolean;
  /** True when `features` came from a "what's in the set" style bulleted list. */
  featuresAreContents?: boolean;
};

const SPEC_LABELS = new Set([
  "product category",
  "category",
  "color",
  "colour",
  "style",
  "capacity",
  "material",
  "size",
  "dimensions",
  "weight",
  "fit",
  "fabric",
  "model",
]);

const SECTION_LABEL =
  /^(product information|product feature|product features|features|specifications?)\s*:?$/i;
const BULLET = /^[-*•]\s+/;
const NUMBERED_FEATURE = /^\s*\d+[.)]\s*/;

function cleanLine(value: string): string {
  return value
    .replace(/\s+/g, " ")
    .replace(/^[-*•]\s*/, "")
    .trim();
}

export function cleanImportedProductTitle(value: string): string {
  return value
    .replace(/^\s*(?:add|new arrival|hot sale)\s+/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseProductCopy(value?: string | null): ProductCopySections {
  const raw = (value ?? "").replace(/\r/g, "").trim();
  if (!raw) return { summary: "", specs: [], features: [], hasStructuredContent: false };

  // Drop supplier/staff placeholder lines (and the short heading right above
  // one) so unfinished copy never reaches customers.
  const rawLines = raw.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const kept: string[] = [];
  for (const line of rawLines) {
    if (/placeholder/i.test(line)) {
      const prev = kept[kept.length - 1];
      if (prev && prev.length <= 40 && !/[.!?]$/.test(prev) && !BULLET.test(prev)) kept.pop();
      continue;
    }
    kept.push(line);
  }
  // A short heading directly followed by "- " bullets is a contents list.
  const contents = new Set<number>();
  let inContents = false;
  kept.forEach((line, i) => {
    const next = kept[i + 1];
    const isHeading = !BULLET.test(line) && line.length <= 40 && !/[.!?]$/.test(line) && !!next && BULLET.test(next);
    if (isHeading) {
      inContents = true;
      contents.add(-(i + 1));
    } else if (inContents && BULLET.test(line)) {
      contents.add(i);
    } else {
      inContents = false;
    }
  });
  const lines = kept
    .map((l, i) => ({ l: cleanLine(l), i }))
    .filter(({ l, i }) => l && !contents.has(-(i + 1)));
  const contentLines = new Set(lines.filter(({ i }) => contents.has(i)).map(({ l }) => l));
  const summary: string[] = [];
  const specs: ProductSpec[] = [];
  const features: string[] = [];
  let inFeatures = false;

  for (const { l: original } of lines) {
    if (contentLines.has(original)) {
      features.push(original);
      continue;
    }
    if (SECTION_LABEL.test(original)) {
      inFeatures = /feature/i.test(original);
      continue;
    }

    const colon = original.match(/^([^:]{2,32}):\s*(.+)$/);
    if (colon) {
      const labelKey = colon[1].trim().toLowerCase();
      if (SPEC_LABELS.has(labelKey)) {
        specs.push({
          label: labelKey.replace(/\b\w/g, (letter) => letter.toUpperCase()),
          value: colon[2].trim(),
        });
        continue;
      }
    }

    const numbered = NUMBERED_FEATURE.test(original);
    if (inFeatures || numbered) {
      const feature = cleanLine(original.replace(NUMBERED_FEATURE, ""));
      if (feature) features.push(feature);
      inFeatures = true;
      continue;
    }

    summary.push(original);
  }

  const uniqueSpecs = specs.filter(
    (spec, index, all) =>
      all.findIndex(
        (candidate) => candidate.label === spec.label && candidate.value === spec.value,
      ) === index,
  );
  const uniqueFeatures = features.filter((feature, index, all) => all.indexOf(feature) === index);
  const hasStructuredContent = uniqueSpecs.length > 0 || uniqueFeatures.length > 0;

  return {
    summary: summary.join("\n\n") || (hasStructuredContent ? "" : raw),
    specs: uniqueSpecs.slice(0, 12),
    features: uniqueFeatures.slice(0, 8),
    hasStructuredContent,
    featuresAreContents: contentLines.size > 0 && uniqueFeatures.length > 0 && features.every((f) => contentLines.has(f)),
  };
}
