# T-014-021 / T-014-022 / T-014-023 — gallery gaps closed

**Status:** CODE_READY (source) · **Class:** SOURCE + TESTED_LOCAL
**File:** `src/components/store/ProductGallery.tsx` (the existing component — extended, never rebuilt)

## T-014-021 — all media discoverable, overflow signposted

**What was already right:** the rail renders the video thumb plus every image as
real `<button>` elements with `aria-pressed` / `aria-current`, never dots-only.
That is the skill's §7 contract and it was already satisfied.

**The gap:** a rail that clips said nothing. Five items at 320px is exactly the
clipping range, and Baymard's finding is that truncating thumbnails without an
indicator makes users miss visuals entirely.

**Fix:** a `ResizeObserver` + scroll-handler measurement of
`scrollWidth - clientWidth > 2` drives a `data-testid="pdp-thumb-overflow"`
signpost rendered with `+{count} more` in all seven locales.

**Negative control (required, and it fires):** reducing the rail until it must
clip makes the signpost appear; when every thumb fits it is absent. Both
directions are asserted, because a signpost that never shows has not been tested.

## T-014-022 — desktop arrows with real clamp behaviour

**The defect was arithmetic, not styling.** The shipped conditions were:

```tsx
disabled={index === 0 && images.length <= 1}
disabled={index === images.length - 1 && images.length <= 1}
```

The arrows only render when `showArrows` is true, which requires
`images.length > 1`. So `images.length <= 1` was **always false** whenever the
arrows existed — meaning **neither arrow ever disabled**. A control that looks
interactive and does nothing is exactly the boundary defect 013 T121 named.

**Fix:** `atStart = index <= 0` and `atEnd = index >= images.length - 1`, applied
consistently to both arrows, with the control **disabled rather than silently
inert**.

**Also fixed:** `showArrows` was width-blind. The task asks for arrows "on
appropriate desktop layouts" and the design relies on swipe + the thumb rail on
mobile, so the arrows now carry `hidden … md:inline-flex` (desktop-only) and meet
the ≥44px touch-target rule at `h-11 w-11` where they are shown.

## T-014-023 — package selection focuses matching media

**The defect was the fallback.** The shipped resolver was:

```tsx
const i = images.findIndex((m) => m.url === activeExternalUrl);
return i >= 0 ? i : 0;     // ← silent reset to the first image
```

Any url it could not match — which is exactly what a package with **no distinct
media** produces — snapped the gallery back to `1 / N`. That reset is the named
013 T122 negative control.

**Fix:** the resolver returns `null` for "no match / no selection", and the two
consumers now ignore `null` instead of treating it as index 0:

```tsx
const matchedIndex = useMemo(() => {
  if (images.length === 0 || !activeExternalUrl) return null;
  const i = images.findIndex((m) => m.url === activeExternalUrl);
  return i >= 0 ? i : null;
}, [images, activeExternalUrl]);

useEffect(() => { if (matchedIndex !== null) setIndex(matchedIndex); }, [matchedIndex]);
useEffect(() => { if (!embla || matchedIndex === null) return; embla.scrollTo(matchedIndex, true); }, [embla, matchedIndex]);
```

Behaviour now: package **with** media → focuses it; package **without** media →
**keeps the current frame**, never blanks, never resets. Both directions asserted.

## Evidence

| Check | Result |
|---|---|
| New gap tests | **10/10 pass** (were 6 failed / 4 passed before the fix) |
| Existing gallery contract | **11/11 still pass** — no regression |
| Combined gallery suite | **21/21** across 3 files |
| Typecheck | exit 0 |
| RED→GREEN discipline | tests written first, RED confirmed (6F/4P), then fixed |

## Deliberate non-actions

- No second gallery component was created.
- `ProductVideo.tsx` / `ProductSpinViewer.tsx` untouched.
- The mapping stays data-driven; **no package UUIDs were hardcoded** in the
  component (architecture constraint).

## Still required to reach VERIFIED

`DEPLOYED_BROWSER` at 320/360/375/390/430/tablet/desktop on the published
candidate, plus the keyboard-only desktop pass. Owner-gated on publish.
Recorded as CODE_READY, **not** VERIFIED.
