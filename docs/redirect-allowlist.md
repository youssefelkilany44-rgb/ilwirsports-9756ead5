# `?redirect=` allowlist & loop-guard spec

Owner: auth platform · Last reviewed: 2026-06-08

Every post-auth surface in the app — `/login`, `/auth/callback`,
`/onboarding`, and any future protected entry point — funnels its
`?redirect=` value through the same two-stage pipeline before deciding
where to navigate. Changing either stage is a cross-cutting change and
MUST be covered by the named tests below.

## Pipeline

```
raw search param
  │
  ▼  stage 1: isSafeInternalPath()   src/lib/redirect-allowlist.ts
  │  drops anything that isn't a strict internal path
  │
  ▼  stage 2: resolveNextStep()      src/lib/next-step.ts
  │  applies loop guards + onboarding gate + role landing
  │
  ▼  final navigation target
```

The resolver MUST only ever see `null` or a value that already passed
stage 1. Call sites enforce this via:

| Surface              | Stage-1 gate                                          |
| -------------------- | ----------------------------------------------------- |
| `/login`             | `validateSearch` → `isSafeInternalPath`               |
| `/auth/callback`     | `safeRedirectOr(params.get("next"), "/")`             |
| `/onboarding`        | `validateSearch` → `isSafeInternalPath`               |

## Stage 1: `isSafeInternalPath`

Accepts only paths that:

- Are strings of length 1–512.
- Start with exactly one `/`.
- Do NOT start with `//` (protocol-relative).
- Contain no backslashes, whitespace, control chars, or `://`.

Everything else is dropped — the surface treats the param as absent.
Reference test: `src/test/redirect-allowlist.test.ts`.

## Stage 2: `resolveNextStep` loop guards

Even a stage-1-safe path can create a loop if it points back at the
surface the user just left. The resolver therefore strips a safe
redirect when it would:

1. Land on an auth surface (`/login`, `/auth`, `/auth/callback`,
   `/admin/login` — incl. query/hash variants).
2. Land on `/onboarding` for a user who has just completed onboarding.

After stripping, the resolver falls back to:

1. `pendingInviteToken` → `/admin/invite/<token>`
2. `onboardingComplete === false` → `/onboarding`
3. `isStaff` → `/admin`
4. `/`

## Failing-test → spec map

When one of these tests fails, the contract above is what regressed.
Read this doc first, then change the code OR the test together —
never one without the other.

| Test file                                | What it locks down                                          |
| ---------------------------------------- | ----------------------------------------------------------- |
| `src/test/redirect-allowlist.test.ts`    | Stage 1 — what counts as a safe internal path.              |
| `src/test/next-step-resolver.test.ts`    | Stage 2 — priority order: redirect > invite > onboarding.   |
| `src/test/redirect-no-loops.test.ts`     | Stage 2 loop guards (auth surfaces + post-onboarding).      |
| `src/test/redirect-matrix.test.ts`       | Cross-surface parity — login, callback, onboarding agree.   |
| `src/test/auth-boot-gate.test.tsx`       | Protected shells never paint before `authBoot.ready()`.     |

## Adding a new post-auth surface

1. Run the raw param through `isSafeInternalPath` (or
   `safeRedirectOr`) at the boundary — never inside the resolver.
2. Pass the result (or `null`) into `resolveNextStep` with the
   user's `onboardingComplete` + `isStaff` flags.
3. Add a row to `MATRIX` in `redirect-matrix.test.ts` if the surface
   introduces a new "shape" of redirect (new query param semantics,
   new role landing, etc.).
4. Wrap the surface with `<AuthBootGate />` so it can't render
   protected UI before the session snapshot is restored.
