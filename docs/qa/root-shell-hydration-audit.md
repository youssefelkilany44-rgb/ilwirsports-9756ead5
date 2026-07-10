# RootShell hydration audit

Effects that mutate `<html>` after SSR and why each is safe under
`suppressHydrationWarning`:

| Source | Attribute / style mutated | Deterministic on SSR? | Handling |
| --- | --- | --- | --- |
| `RootShell` SSR render | `lang`, `dir`, `class="light"`, `style.color-scheme` | Yes — derived from `ilwir_locale` / `ilwir_theme` cookies and route locale in `getRootDocumentAttributesFromCookieHeader` | Rendered on the server; client hydration reads the same cookies, so values match. Covered by `src/test/root-shell-hydration.test.tsx`. |
| `applyThemeMode` (`src/lib/theme-prefs.ts`) | `.light` class, `style.color-scheme` | Yes — but only fires when user toggles theme; initial mode is SSR-rendered | Idempotent with SSR output. |
| `useKeyboardInset` (`src/hooks/use-keyboard-inset.ts`) | `style.--kb-inset`, `data-kb-open` | No — depends on `visualViewport`, only exists in browser | Client-only mutation post-mount; `suppressHydrationWarning` on `<html>` prevents React from diffing. |
| `BarakahAmbience` (`src/components/BarakahAmbience.tsx`) | `data-barakah`, `data-glow`, `data-ramadan`, `data-friday` | Partially — Friday/Ramadan flags are date-dependent and per-user | Client-only after profile fetch; suppressed. |

## Deterministic values are already SSR-rendered

`lang`, `dir`, theme class, and `color-scheme` are computed from the request
cookies during SSR (see `RootShell` + `getRootDocumentAttributesFromCookieHeader`).
Effects that touch these values on the client produce the same output, so
`suppressHydrationWarning` covers only the genuinely dynamic attributes
(`--kb-inset`, `data-kb-open`, barakah datasets).

## Regression coverage

- `src/test/root-shell-hydration.test.tsx` — asserts SSR-rendered `<html>`
  attributes for 5 locale/theme combinations and confirms hydration does
  not log a mismatch.
- `e2e/root-shell-hydration.spec.ts` — asserts no
  hydration/nesting console warnings on fresh SSR load and after client
  navigation.
- `.github/workflows/root-shell-hydration.yml` — CI gate for both.
