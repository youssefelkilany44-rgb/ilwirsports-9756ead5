# GlobalProofTiles

Three-up "global proof" tile row on the Home screen (Sessions / Clubs / MVPs).
Premium cascade animation, scroll-triggered, motion-policy aware.

## Props

| Prop           | Type                              | Default     | Notes |
| -------------- | --------------------------------- | ----------- | ----- |
| `sessions`     | `number \| null \| undefined`     | —           | `undefined` = loading skeleton; `null` = `—` fallback. |
| `clubs`        | `number \| null \| undefined`     | —           | Same value semantics as `sessions`. |
| `mvps`         | `number \| null \| undefined`     | —           | Same value semantics as `sessions`. |
| `motionMode`   | `"subtle" \| "premium"`           | `"premium"` | Selects a baseline timing preset (see `proof-tiles-motion.ts`). |
| `motionTokens` | `Partial<ProofMotionTokens>`      | —           | Per-call override merged on top of the chosen mode. |

### `ProofMotionTokens`

Defined in `src/components/home/proof-tiles-motion.ts`:

```ts
interface ProofMotionTokens {
  stagger: number;            // children stagger (s)
  delayChildren: number;      // delay before first child (s)
  itemDuration: number;       // per-tile duration (s)
  itemEasing: Transition["ease"];
  spring: { stiffness: number; damping: number; mass: number };
  iconDelay: number;          // delay for icon pop (s)
  dotDuration: number;        // glow-dot pulse duration (s)
  shimmer: boolean;           // enable one-shot shimmer sweep
  shimmerDuration: number;    // shimmer sweep duration (s)
}
```

`PROOF_MOTION_TOKENS.subtle` is the calm preset; `PROOF_MOTION_TOKENS.premium`
is the showcase preset (default).

## Behavior

- **Scroll-trigger**: cascade only plays once the section enters the viewport
  (`useInView`, `once: true`, `amount: 0.35`).
- **Reduced motion**: honors both `prefers-reduced-motion` and the in-app
  manual override (`useMotionPreference`). When reduced, tiles fade in only —
  no cascade, no shimmer, no analytics fire.
- **Analytics**: fires `home_proof_tiles_cascade_play` exactly once per
  browser (via `trackOnce`) the first time the cascade actually plays.
  Payload: `{ motion_mode: "subtle" | "premium" }`.

## Examples

```tsx
// Default (premium cascade)
<GlobalProofTiles sessions={sessions} clubs={clubs} mvps={mvps} />

// Calmer cascade for surfaces below the fold
<GlobalProofTiles
  sessions={sessions}
  clubs={clubs}
  mvps={mvps}
  motionMode="subtle"
/>

// Per-surface tuning
<GlobalProofTiles
  sessions={sessions}
  clubs={clubs}
  mvps={mvps}
  motionMode="premium"
  motionTokens={{ stagger: 0.18, dotDuration: 1.0 }}
/>
```

## Dev harness

Visit `/dev/proof-tiles` for a side-by-side comparison of every preset and
state (loading / fallback / ready). Not linked from the app.
