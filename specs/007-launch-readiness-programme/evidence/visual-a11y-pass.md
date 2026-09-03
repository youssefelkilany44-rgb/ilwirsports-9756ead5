# T067 Measured visual and accessibility pass
Target: https://ilwirsports.app
Requested SHA: fb4abd437
Observed SHA: 2a84ec89c

| Route | Locale | Viewport | dir | Overflow | scrollWidth | clientWidth | Keyboard reachable | Tap-target violations | Heading levels | Empty-state signal | Console errors | Failed requests |
|---|---|---:|---|---|---:|---:|---|---:|---|---|---:|---:|
| Home | en | 375x900 | ltr | false | 375 | 375 | true | 18 | 2,1 | true | 0 | 0 |
| Sessions | en | 375x900 | ltr | false | 375 | 375 | true | 20 | 1,2 | false | 0 | 0 |
| Chats | en | 375x900 | ltr | false | 375 | 375 | true | 20 | 3,3,2,1 | true | 0 | 0 |
| Clubs | en | 375x900 | ltr | false | 375 | 375 | true | 20 | 1,2,2,1 | false | 0 | 0 |
| Deen | en | 375x900 | ltr | false | 375 | 375 | true | 18 | 2 | false | 0 | 0 |
| Store | en | 375x900 | ltr | false | 375 | 375 | true | 20 | 1,2,3,2 | false | 0 | 0 |
| Profile | en | 375x900 | ltr | false | 375 | 375 | true | 20 | 1,3,3,2,2,2,2 | false | 0 | 0 |
| Home | en | 1440x900 | ltr | false | 1440 | 1440 | true | 18 | 2 | true | 0 | 0 |
| Sessions | en | 1440x900 | ltr | false | 1440 | 1440 | true | 20 | 1,2 | true | 0 | 0 |
| Chats | en | 1440x900 | ltr | false | 1440 | 1440 | true | 20 | 3,2 | true | 0 | 0 |
| Clubs | en | 1440x900 | ltr | false | 1440 | 1440 | true | 20 | 1,2,2 | true | 0 | 0 |
| Deen | en | 1440x900 | ltr | false | 1440 | 1440 | true | 18 | 2 | true | 0 | 0 |
| Store | en | 1440x900 | ltr | false | 1440 | 1440 | true | 20 | 1,2,3,2 | true | 0 | 0 |
| Profile | en | 1440x900 | ltr | false | 1440 | 1440 | true | 20 | 1,3,3,2,2,2,2 | true | 0 | 0 |
| Home | ar | 375x900 | ltr | false | 375 | 375 | true | 18 | 2 | false | 0 | 0 |
| Sessions | ar | 375x900 | ltr | false | 375 | 375 | true | 20 | 1,2 | false | 0 | 0 |
| Chats | ar | 375x900 | ltr | false | 375 | 375 | true | 20 | 3,2 | false | 0 | 0 |
| Clubs | ar | 375x900 | rtl | false | 375 | 375 | true | 20 | 1,2,2,1 | false | 2 | 2 |
| Deen | ar | 375x900 | ltr | false | 375 | 375 | true | 18 | 2 | false | 1 | 1 |
| Store | ar | 375x900 | ltr | false | 375 | 375 | true | 20 | 1,2,3,2 | false | 0 | 0 |
| Profile | ar | 375x900 | ltr | false | 375 | 375 | true | 20 | 1,3,3,2,2,2,2 | false | 0 | 0 |
| Home | ar | 1440x900 | ltr | false | 1440 | 1440 | true | 18 | 2 | true | 0 | 0 |
| Sessions | ar | 1440x900 | ltr | false | 1440 | 1440 | true | 20 | 1,2 | true | 0 | 0 |
| Chats | ar | 1440x900 | ltr | false | 1440 | 1440 | true | 20 | 3,2 | true | 2 | 2 |
| Clubs | ar | 1440x900 | ltr | false | 1440 | 1440 | true | 20 | 1,2,2 | true | 1 | 1 |
| Deen | ar | 1440x900 | ltr | false | 1440 | 1440 | true | 18 | 2 | true | 1 | 1 |
| Store | ar | 1440x900 | ltr | false | 1440 | 1440 | true | 20 | 1,2,3,2 | true | 0 | 0 |
| Profile | ar | 1440x900 | ltr | false | 1440 | 1440 | true | 20 | 1,3,3,2,2,2,2 | true | 0 | 0 |

Contrast: this harness records the runtime slot for computed contrast, but does not invent a ratio where the page exposes no reliable foreground/background pair; source contrast gate negative-control evidence is recorded separately.

NOT DONE: production SHA mismatch; signed-in authenticated fixture; contrast ratios for pages without an unambiguous computed text/background pair.