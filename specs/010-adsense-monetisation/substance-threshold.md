# Substance Threshold & Content Quality Standard (FR-009)

**Specification:** [spec.md](spec.md) · **Tasks:** [tasks.md](tasks.md) · **Target:** Google AdSense "Low Value Content" Remediation

---

## 1. The Principle: Grounded Substance vs. Thin Shells

Google AdSense rejects sites dominated by thin directory shells, empty listings, or duplicated boilerplate.
To eliminate the primary rejection root cause across ILWIR's 343 indexable URLs, we enforce an empirical, automated gate that measures **rendered crawler content**, not source code length or component size.

### Non-Negotiable Law (FR-007)
**Nothing is fabricated or padded to pass.**
A club or venue without sufficient real operational data (members, scheduled sessions, tournaments, or authentic descriptions) is **de-indexed (`noindex,follow`) and removed from sitemaps**. It is never padded with invented prose.

---

## 2. Measurable Threshold Criteria

A URL is classified as **`Substantial: YES`** if and only if it passes all three algorithmic criteria:

### Criterion A: Rendered Crawler Word Count
- **Informational / Editorial / Sport Hubs**: $\ge 300$ words of clean body text.
- **Club / Venue Directory Hubs**: $\ge 150$ words of clean body text.
- **Extraction Algorithm**:
  1. Strip all `<script>`, `<style>`, `<svg>`, `<noscript>`, and `<template>` elements.
  2. Strip site-wide navigation chrome (`<header>`, `<footer>`, mobile bottom navigation bar).
  3. Extract text content, collapse whitespace, and tokenize into alphanumeric words.

### Criterion B: Lexical Diversity (Anti-Padding Protection)
Padding a thin page by repeating generic marketing slogans or sentences fails immediately under the **Type-Token Ratio (TTR)**:
$$\text{TTR} = \frac{\text{Count of Unique Words}}{\text{Total Word Count}} \ge 0.35$$
- *Control*: A page containing 600 words constructed by looping a 20-word phrase 30 times has a TTR of $20 / 600 = 0.033$, failing the $0.35$ requirement.

### Criterion C: N-Gram Repetition Ceiling
- No 5-word sequence (5-gram) may occur more than $3$ times across the document.
- Redundant paragraph duplication is detected and rejected.

### Criterion D: Entity Groundedness (Clubs & Venues)
- For clubs: Must have $\text{member\_count} > 0$ OR $\text{sessions} > 0$ OR $\text{tournaments} > 0$ OR a custom description $\ge 80$ characters.
- For venues: Must have active sessions OR a verified street address with geographic coordinates (`lat`, `lng`).
- Any club or venue lacking real operational records is flagged `Substantial: NO`, receives `noindex,follow`, and is excluded from sitemaps.

---

## 3. Mathematical & Algorithmic Gate Reference

```typescript
export interface SubstanceEvaluation {
  url: string;
  totalWords: number;
  uniqueWords: number;
  ttr: number;
  maxRepeated5GramCount: number;
  isGrounded: boolean;
  substantial: boolean;
  reason?: string;
}

export function evaluateContentSubstance(text: string, isGrounded: boolean, minWords = 150): SubstanceEvaluation {
  const words = text.toLowerCase().match(/\b[a-z0-9'-]+\b/g) || [];
  const totalWords = words.length;
  const uniqueWords = new Set(words).size;
  const ttr = totalWords > 0 ? uniqueWords / totalWords : 0;

  // 5-gram repetition check
  const fiveGrams = new Map<string, number>();
  let maxRepeated5GramCount = 0;
  for (let i = 0; i <= words.length - 5; i++) {
    const gram = words.slice(i, i + 5).join(" ");
    const count = (fiveGrams.get(gram) || 0) + 1;
    fiveGrams.set(gram, count);
    if (count > maxRepeated5GramCount) maxRepeated5GramCount = count;
  }

  if (totalWords < minWords) {
    return { url: "", totalWords, uniqueWords, ttr, maxRepeated5GramCount, isGrounded, substantial: false, reason: `Word count ${totalWords} below minimum ${minWords}` };
  }
  if (ttr < 0.35) {
    return { url: "", totalWords, uniqueWords, ttr, maxRepeated5GramCount, isGrounded, substantial: false, reason: `Lexical diversity TTR ${ttr.toFixed(3)} below 0.35 threshold (repetitive filler)` };
  }
  if (maxRepeated5GramCount > 3) {
    return { url: "", totalWords, uniqueWords, ttr, maxRepeated5GramCount, isGrounded, substantial: false, reason: `Repeated 5-gram count ${maxRepeated5GramCount} exceeds ceiling of 3` };
  }
  if (!isGrounded) {
    return { url: "", totalWords, uniqueWords, ttr, maxRepeated5GramCount, isGrounded, substantial: false, reason: "Ungrounded entity lacking real member, session, or facility data" };
  }

  return { url: "", totalWords, uniqueWords, ttr, maxRepeated5GramCount, isGrounded, substantial: true };
}
```

---

## 4. Remediation Hierarchy

1. **Subtract Thin URLs First (Immediate & Reversible)**:
   Any URL failing this threshold is removed from `sitemap-*.xml` and emitted with `<meta name="robots" content="noindex,follow">`. This immediately stops thin pages from dragging down site-level domain quality.
2. **Re-Index Only Upon Real Grounding**:
   When a club or venue organizes active sessions or adds verified members, it automatically crosses the threshold, is added back to the sitemap, and is flipped to `index,follow`.
