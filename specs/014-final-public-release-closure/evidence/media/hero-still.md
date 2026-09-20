# T-014-020 — Still hero when `primary_media = video`

**Status:** CODE_READY (source) · **Class:** SOURCE + TESTED_LOCAL
**Files:** `src/components/store/ProductDetail.tsx` (wiring only), `src/components/store/ProductGallery.tsx`

## The defect (real, and it was the default path for the launch product)

`ProductDetail.tsx` mounted `ProductVideo` as the hero whenever the product had a
video and `primary_media === 'video'`:

```tsx
const showVideoHero = hasVideo && mediaFocus === "video";
// and, on mount:
} else if (mediaFocus === null && hasProductVideo && productPrimaryMedia === "video") {
  setMediaFocus("video");   // ← the video lock
}
```

The live flagship `ilwir-obsidian-energy` has `primary_media = 'video'`, so the
**first painted frame on the launch product was a video player**, and the four
verified 1254×1254 stills sat behind it. That is precisely what FD-2 forbids and
what T-014-020 exists to fix.

## The fix

Two rules, both minimal:

1. **The hero is a still unless the user chooses the video.**
   `showVideoHero = hasVideo && (mediaFocus === "video" || images.length === 0)`
2. **The mount-time auto-focus is removed.** The effect that set
   `mediaFocus = "video"` on mount no longer exists, so `primary_media` can no
   longer pre-empt the merchandise. `primary_media` intent is still expressed —
   the video thumbnail is present in the rail and the film is one tap away.

### Negative control, handled explicitly

`|| images.length === 0` is the task's required negative control: a product with
**only** a video still heroes the video, so the frame is never an empty box. The
change does not make video unreachable for any product.

## Evidence

| Check | Result |
|---|---|
| First painted frame on a video-primary product | a still `<img>` |
| Video reachable | yes — thumb in the rail, and by explicit selection |
| Video-only product | heroes the video, no empty frame |
| Focused gallery tests | **21/21** across 3 files (10 new + 11 existing) |
| Typecheck | exit 0 |

## What was deliberately NOT done

- `ProductVideo.tsx` and `ProductSpinViewer.tsx` were **not** replaced or
  refactored (architecture constraint).
- `ProductDetail.tsx` received a **wiring edit only**; no unrelated refactor in
  a 110 KB file.
- No second gallery was created.

## Still required for this task to become VERIFIED

`DEPLOYED_BROWSER` proof at 375px and desktop on the published candidate. Source
and local test evidence is complete; the deployed half needs a publish, which is
owner-gated. Recorded as CODE_READY, **not** VERIFIED.
