export type ProductSpec = { label: string; value: string };

export type ProductCopySections = {
  summary: string;
  specs: ProductSpec[];
  features: string[];
  hasStructuredContent: boolean;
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

  const lines = raw.split(/\n+/).map(cleanLine).filter(Boolean);
  const summary: string[] = [];
  const specs: ProductSpec[] = [];
  const features: string[] = [];
  let inFeatures = false;

  for (const original of lines) {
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
  };
}
