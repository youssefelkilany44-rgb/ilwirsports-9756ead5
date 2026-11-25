# R11: Storefront reduced-motion hydration correction

## Scope

Agent05 helper, isolated worktree `D:/app/ilwir-agent05-r11-store-hydration`, branch `fix/omnicommerce-store-hydration`, from deployed Release E `8a8fa85455ddde34de979613b6e9658dd9765f4d`. The production change is restricted to the local `Reveal` component in `src/components/store/Storefront.tsx`.

No backend, database, MCP, payment, inventory, authoring, authentication or publication contract changed. No new feature flag or dependency. Root remains the sole production coordinator.

## Reproduced failure and correction

Release E rendered a `motion.div` for ordinary motion and a Fragment for reduced motion. SSR cannot know the browser's OS motion preference. A reduced-motion first client render removed the server host node and React regenerated the subtree.

The independent fresh guest 375px browser pair passed with explicit `no-preference`, but produced React 418 (`args[]=HTML`) with `reduce`. Both contexts started without the public feature-flag cache. This isolates the reduced-motion condition without stored auth or feature-state differences.

- `R11-E-hydration-no-preference.json`: SHA256 `451b462d581f2c434328313f002295b1a8cd0f2b2106131f3ff63966827c2c34`.
- `R11-E-hydration-reduce.json`: SHA256 `f86072446eb2aa835b6261e0c9f6f0d7079e88642cb643549fd6bb99b1a83da3`.

The correction keeps the host node and initial opacity/translation identical on SSR and the first client render. Reduced motion reveals content with duration 0 and delay 0, without waiting for viewport entry. Ordinary motion retains the existing viewport animation, easing and stagger. Wrapper and product nodes survive hydration and a later preference switch.

SSR content and the existing no-JavaScript visibility rule remain. No warning suppression, disabled SSR, broad preference-hook change, or weakened error capture was introduced.

## Verification at this commit

The new five-case test renders the actual Storefront and installed Framer Motion through `renderToString` and `hydrateRoot`. It checks recoverable errors, console hydration warnings, identical initial styles, node identity, immediate reduced-motion visibility without viewport entry/stagger, normal viewport animation, and a later preference switch. A deliberate element mismatch proves that the detector catches actual hydration failures.

Public fixture data, auth, translations, feature flags and unrelated child surfaces are explicit mocks. The preference boolean is false for SSR and true before hydration, matching the independently observed browser condition. Real Reveal rendering, Framer DOM/animation behavior and React hydration remain in the test. These checks do not prove provider or signed-in production behavior.

```text
node node_modules/vitest/vitest.mjs run src/test/038-r11-storefront-hydration.test.tsx --project=unit --minWorkers=1 --maxWorkers=1 --no-file-parallelism
node node_modules/vitest/vitest.mjs run src/test/038-r10-featured-hero.test.tsx src/test/038-r10-homepage-recovery.test.tsx src/test/036-r224-public-storefront-ssr-policy.test.ts --project=unit --minWorkers=1 --maxWorkers=1 --no-file-parallelism
```

- Unchanged source RED: 5 tests, 2 passing controls, 3 expected failures; actual React hydration error captured.
- Corrected source GREEN: same five assertions, 5/5 passed.
- Preserved authored-hero/recovery/SSR suites: 19/19 passed across three files.
- First wrapper exited 1 for formatting lint after all above behavioral checks passed. Whole Storefront baseline already had 132 lint errors. No whole-file lint pass is claimed.
- Only the owned Reveal block and new test were formatted. All source bytes outside Reveal exactly match deployed E.
- Semantic TypeScript TSX AST comparison of tested pre-format versus formatted source/test passed. Kinds, literals, identifiers, operators and recursive structure are equal; redundant parentheses, comments/locations and compiler-discarded newline-only JSX indentation are excluded.
- Final post-format five-case GREEN and scoped lint are pending at this commit. Root authorized committing this coherent source to permit independent review while the other lane held the validation lease.

All raw results and pins are in `D:/app/ilwirsports2/_codex_work/.agentic/ilwir/omnicommerce/`: `R11-store-hydration-validation.json`, red/green/preserved logs and reports, `R11-store-hydration-format.json`, and `R11-store-hydration-format-equivalence.json`. Final checks will attach a separate exact-commit receipt without rewriting historical results.

## Remaining acceptance

Independent pinned review, final affected checks, root protected guard, off-machine build, normal main promotion, Lovable import/publication and live reduced-motion acceptance remain separate. This helper performed no full TypeScript gate, local production build, push, migration or deployment.

After root publishes: verify exact served release identity, fresh guest and approved signed-in Store at 320/375/768/1280px under reduce and no-preference, zero React 418/page errors, visible hero/catalog, preserved image containment and no overflow. Check normal viewport reveal and immediate reduced-motion visibility, then preserve existing store/cart and guest private-route journeys.

## Instructions applied

| Skill or instruction | Invoked how | Effect |
| --- | --- | --- |
| WorkBuddy hub, Senior Developer, Webapp Testing Expert | Actual local SKILL.md files read in this continuation | Small owning-boundary fix, meaningful negative/positive controls, explicit mocks, independent review |
| Existing Spec Kit workflow | check-prerequisites.ps1 -Json -PathsOnly with SPECIFY_FEATURE_DIRECTORY=specs/038-omnicommerce and SPECIFY_FEATURE_NO_PERSIST=1 | Exact Spec038 selection verified; no workflow reset |
| AGENTS/HANDOFF | Frozen Release E copies read before editing | One isolated writer, preserved dependencies, separate source/release/live evidence |

NOT DONE at commit: final post-format checks, independent approval, guarded release and deployed acceptance. The implementation is ready for those gates; program completion is not claimed.
