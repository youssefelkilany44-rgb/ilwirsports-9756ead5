# QA — Ask ILWIR companion: locale, voice, and mobile layout

Automated coverage:
- `src/test/ask-ilwir-voice-locale.test.ts` — recognizer + voice base mapping.
- `src/test/ask-ilwir-effective-locale.test.ts` — chat override wins over
  app locale for both recognizer and synthesis voice; switching either
  re-picks a matching voice.
- `src/test/ask-ilwir-pill-prefs.test.ts` — expand/collapse persists to
  `localStorage["ilwir:ask_pill_prefs_v1"]` for both the drag handle and
  the maximize/minimize button, and does not clobber sibling prefs.
- `src/test/ask-ilwir-walkthrough-guides.test.ts` — locale fallback for
  walkthrough dictionaries.

## Manual QA — Voice + locale switching

Run per locale (en, ms, ar, id, tr, ur, fr):

1. Change app language via Settings.
2. Open the FloatingAskPill and tap the mic.
   - **Expected:** recognizer `lang` = `LOCALE_TO_BCP47[locale]`.
3. Toggle Speak (volume icon).
   - **Expected:** picked voice `lang` starts with the same base language
     (ms → id-ID; en → en-GB/US when no en-MY).
4. Open the Languages menu in the sheet header, pick a different locale.
   - **Expected:** recognizer + voice both re-route to that locale on the
     next mic/Speak, WITHOUT changing the app locale elsewhere.
5. Pick "Auto" in the Languages menu.
   - **Expected:** effective locale reverts to app locale.

## Manual QA — Voice fallback to Auto when unavailable

Simulate a missing voice per locale (browser without that voice pack):

1. Ensure the OS has no voice for the target locale.
2. Toggle Speak in the pill.
   - **Expected:** the voice `<select>` shows either a base-language
     variant (e.g. `en` → `en-GB`) OR falls back to the first available
     system voice ("Auto"). No crash, no silent state.
3. Confirm the fallback matrix:

| Input                            | Expected                          |
| -------------------------------- | --------------------------------- |
| ms locale, no ms voice           | id-ID voice                       |
| en locale, no en-MY              | en-GB, then en-US                 |
| Region variant missing           | Base-language voice               |
| Nothing matches                  | `null` → UI renders Auto/default  |
| Empty voice list                 | `null` → UI renders Auto/default  |

## Manual QA — Mobile layout persistence

1. Open the pill on mobile (≤ 390px wide).
2. Tap the top drag handle.
   - **Expected:** sheet expands to 95dvh; `expanded=true` is written to
     `localStorage["ilwir:ask_pill_prefs_v1"]`.
3. Reload the page and reopen the pill.
   - **Expected:** sheet reopens at 95dvh.
4. Tap the Minimize button in the header.
   - **Expected:** sheet collapses to 62dvh; storage now shows
     `expanded=false`.
5. Reload — sheet reopens at 62dvh.
6. Change chat locale, toggle Speak, pick a voice.
   - **Expected:** all three persist across reload and coexist with the
     `expanded` value (no key clobbering).
