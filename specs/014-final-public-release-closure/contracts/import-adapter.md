# Contract — Import adapter

Referenced by `research.md` §6 and `spec.md` FD-5.
Implements T-014-110..112 (**P1 — must not block the physical Store launch**).

**Current state:** `specs/one-link-product-importer/` contains exactly one file, `spec.md`
(3,523 B). There is no plan, no tasks, and no adapter contract. `.claude/skills/ilwir-product-importer`
exists. This document is the missing contract, written now so the P1 build needs no
architectural invention.

---

## 1. The one invariant

```
ANY SOURCE  ->  ADAPTER  ->  NORMALIZED ADMIN DRAFT  ->  HUMAN REVIEW  ->  PUBLISH
```

Every adapter terminates at a **draft**. No adapter reaches a live product, a price, a feed,
or a customer. The human review step is not skippable and not automatable.

---

## 2. The seven NEVERs

These are absolute. An adapter that violates any one of them is rejected regardless of how
well it works.

1. **Never auto-publish.** Output status is always `draft`.
2. **Never invent stock.** Unknown quantity is `null` + `needs_review`, never `0` and never a guess.
3. **Never invent a GTIN.** An absent or unverifiable GTIN stays absent. A fabricated GTIN is a compliance violation, not a data-quality issue.
4. **Never invent brand claims.** Certifications, materials, performance claims and endorsements are copied only with provenance, or dropped.
5. **Never invent shipping.** Unknown weight, dimensions or ship-from is `null` + `needs_review`.
6. **Never charge immediately.** Import is a catalogue operation and touches no money path.
7. **Never silently overwrite a live product.** A collision produces a **proposed diff** the admin approves field by field.

---

## 3. Adapters

| Adapter | Input | Status |
|---|---|---|
| `MANUAL` | admin-entered fields | P1 — build first; it is the reference implementation |
| `JSON` | structured document | P1 |
| `CSV` | tabular, one row per product or variant | P1 |
| `ALIEXPRESS` | official/permitted API only | P1+, only where a compliant API exists |
| `SHOPEE` | official/permitted API only | P1+, same condition |
| future | — | must implement this contract unchanged |

**Compliance gate.** A marketplace adapter is built only where an official or otherwise
permitted API exists. Scraping a marketplace that forbids it is not an engineering trade-off;
it is out of scope. If no compliant API exists, the adapter is not built and the reason is
recorded.

---

## 4. Provenance envelope

Every imported field is wrapped. A bare value is never accepted.

```
{
  value:        <normalized value | null>,
  source:       "MANUAL" | "JSON" | "CSV" | "ALIEXPRESS" | "SHOPEE" | ...,
  source_ref:   <url | file | row identifier>,
  confidence:   "high" | "medium" | "low" | null,
  needs_review: boolean,
  imported_at:  <timestamp>
}
```

**Rules**

- `value: null` with `needs_review: true` is a valid, honest result. It is strictly better than
  a plausible guess.
- `confidence` is only meaningful for inferred or mapped fields (category, size normalisation,
  colour naming). A directly-copied title carries `null` confidence, not `"high"`.
- `needs_review` defaults to **true** for anything not directly and unambiguously copied.
- Provenance is retained after publication so the origin of any field is answerable later.

---

## 5. Field-level requirements

| Field group | Import behaviour |
|---|---|
| Title / description | copy verbatim; flag if truncated or machine-translated |
| Images | rehost via the existing SSRF-guarded, staff-gated path; **bytes as-is**; never hotlink |
| Price | import as a **proposal**; the admin sets the real price; currency must be explicit |
| Compare-at price | only if genuinely present at source; never derived from a discount claim |
| Variants / options | normalise size and colour where mapping is confident; otherwise pass through and flag |
| Stock | `null` + review unless the source is authoritative |
| GTIN / MPN / brand | copy only if present; never derive |
| Weight / dimensions | `null` + review unless the source is authoritative |
| Category / collection | propose; admin confirms |
| SEO fields | propose; never auto-publish structured data from imported claims |
| Product kind / capabilities | proposed against the capability atoms (T-014-030), never guessed |

**Media note.** The rehost path copies bytes without crop, resize or transcode. Derivative
generation is a separate authoring-time step (T-014-024) and is not the importer's job. Do not
claim the importer produces a responsive ladder.

---

## 6. Collision handling

Match by slug, then GTIN, then title similarity.

- **No match** → new draft.
- **Match** → a proposed diff against the existing product. Per field: keep current / accept
  imported / edit. Nothing is applied until the admin approves.
- A live product with orders is **never** mutated by an import without explicit field-by-field
  approval, and its kind can never be changed by an import.

---

## 7. Review gate

Publication is blocked while any field carries `needs_review: true`, unless the admin
explicitly clears it. Clearing is an audited action recording who cleared what and when.

The publish gate additionally requires the existing media-readiness checks: alt text present,
cover image present, and for digital products an attached asset.

---

## 8. Security boundaries

- Import is staff-only, `assertStaff` on every entry point.
- URL fetching keeps the existing SSRF guard and the 8 MB cap. No private-range hosts, no
  redirect chains to internal addresses.
- Imported HTML is sanitised before storage. Imported text is never rendered as raw HTML.
- Rate-limited per staff user. Every import writes an audit row.
- Imported content never enters a feed, a pixel, or JSON-LD until published.

---

## 9. Acceptance

| Check | Evidence class |
|---|---|
| Each adapter produces a draft, never a live product | TESTED_LOCAL |
| Unknown stock imports as `null` + review, never `0` | TESTED_LOCAL |
| Absent GTIN stays absent | TESTED_LOCAL |
| Colliding import produces a diff, applies nothing | TESTED_LOCAL |
| `needs_review` blocks publish until cleared | TESTED_LOCAL |
| Clearing review writes an audit row naming the actor | LIVE_DB |
| Non-staff import refused (real 307/42501) | LIVE_DB |
| SSRF guard refuses a private-range URL | TESTED_LOCAL |
| Provenance survives publication | LIVE_DB |

**Negative controls.** Feed an adapter a source with missing stock, missing GTIN, missing
weight and a colliding slug **simultaneously**, and confirm four honest gaps plus one diff —
not four invented values plus a silent overwrite. That single fixture is the importer's real
regression test.
