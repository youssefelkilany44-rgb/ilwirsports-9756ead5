---
name: apple-design
description: Apple-grade visual clarity system for UI work — design tokens, typographic scale, restrained palettes, whitespace rhythm, layout patterns, and copywriting discipline. Use when building or auditing any user-facing interface, when a screen must read cleanly in BOTH light and dark mode, when text/box contrast is being judged, or when the ask is "make it premium / luxury / not AI slop". Pairs with /no-ai-slop, /better-interface, /better-ui, /better-typography, /better-colors.
---

# Apple Design Skill

Upstream: https://github.com/chaos-xxl/apple-design-skill (MIT).
Full self-contained ruleset: `CLAUDE.md` in this directory. Module prompts in `prompts/`,
worked examples in `examples/`.

## How to use it

1. Read `CLAUDE.md` — it is self-contained (tokens, type scale, layout, copy).
2. For a focused task, read only the module you need:
   - `prompts/design-tokens.md` — colors, spacing, radii, shadows, breakpoints
   - `prompts/typography.md` — font stacks + size/weight/line-height scale
   - `prompts/layout-patterns.md` — hero, grid, card, scroll section templates
   - `prompts/copywriting.md` — headline/body voice
   - `prompts/image-curation.md` — imagery selection + CSS fallbacks

## IMPORTANT — adapting this to a dark luxury brand (ILWIR Sports)

This skill's literal palette is **light-first** (`#FFFFFF`, `#F5F5F7`, `#1D1D1F`).
ILWIR is **obsidian + emerald + gold**. Do NOT paste Apple's hex values into ILWIR.

Take the **method**, not the palette:

- **Token discipline** — never hard-code a raw color/size in a component. Every value
  comes from a semantic token so light and dark resolve as a complete set.
- **Contrast is a requirement, not a taste call** — body text must clear WCAG AA
  (4.5:1) against its OWN surface, in BOTH themes. "Looks fine on my monitor" is not
  evidence; compute the ratio.
- **Whitespace rhythm** — 80–120px between major sections; crowding reads as cheap.
- **Typographic hierarchy carries the page** — size/weight steps, not boxes and borders.
- **Restraint** — one accent doing the work, everything else quiet.

### The two failure modes this skill exists to prevent here

- **Dark mode too dark**: near-black text-on-near-black, or `text-muted` at
  ~2:1. Fix by raising the *text* token, not by lightening the whole surface.
- **Light mode pale-on-pale / black boxes**: a panel that hard-codes a dark
  background keeps near-white text when the theme flips → unreadable. Every
  surface AND its text must come from the same token set.

Never define a color only inside a `@media (prefers-color-scheme: dark)` or
`[data-theme]` block — the un-stamped "system" state then renders one theme's
text on the other theme's ground.
