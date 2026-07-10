# QA — Ask ILWIR voice + walkthrough locale switching

Automated coverage:
- `src/test/ask-ilwir-voice-locale.test.ts` — recognizer tag, voice
  preference order, ms→id-ID fallback, empty/unknown handling.
- `src/test/ask-ilwir-walkthrough-guides.test.ts` — every id resolves in
  every locale; unknown ids/locales fall back safely.
- `src/test/deep-walkthrough.test.tsx` — route view renders correct guide
  per id/alias, empty state, localized title, CTA loading, Back-with-from.

## Manual QA (run per locale: en, ms, ar, id, tr, ur, fr)

1. Set app language via the settings switcher.
2. Open the FloatingAskPill.
3. Tap the mic. Speak a phrase in the active language.
   - **Expected:** recognizer `lang` matches `LOCALE_TO_BCP47[locale]`;
     transcript appears in the composer.
4. Toggle Speak (volume icon).
   - **Expected:** the reply is read using a voice whose `lang` starts
     with the same base language (ms falls back to id-ID; en to en-GB/US).
5. Change the app language while the pill is open.
   - **Expected:** the recognizer picks up the new tag on the next Start;
     the voice picker re-selects a matching voice automatically.
6. Open `/deep/walkthrough/create_session` (and each alias).
   - **Expected:** title + intro appear in the active locale; Back returns
     via `history.back()` or `?from=` when present; CTA shows "Opening…"
     while navigating.
7. Open `/deep/walkthrough/does-not-exist`.
   - **Expected:** Guide not found empty state with Back + Ask ILWIR CTAs.

## Fallback matrix

| Input                              | Expected                          |
| ---------------------------------- | --------------------------------- |
| Locale with no matching voice      | Base-language voice, else null    |
| ms locale, no ms voice installed   | id-ID voice                       |
| Missing translated `steps`         | English steps                     |
| Unknown locale (e.g. `zz`)         | English dictionary                |
| Unknown walkthrough id             | `getGuide` → null / empty state   |
