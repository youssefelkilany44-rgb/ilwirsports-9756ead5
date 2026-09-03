# T068 contrast gate negative control

Repository: `D:/app/ilwirsports2/_codex_work/ilwir-a3-verify`

The gate was first run clean:

```text
npx.cmd vitest run src/test/contrast-wcag-aa.test.ts --reporter=verbose
3 tests passed
```

Negative control: a temporary evidence-only source probe containing `text-mist/60` was introduced at `src/verification-low-alpha-probe.ts`, then the same command was run. It failed as required:

```text
Found 1 sub-4.5:1 contrast violations:
src\verification-low-alpha-probe.ts:2 -> text-mist/60
Test Files 1 failed | Tests 1 failed | 2 passed
EXIT_CODE=1
```

The temporary probe was removed immediately after the negative control. It is not part of the product or evidence tree. This demonstrates that the gate detects the low-alpha class; it is not merely a green source-contract test.

NOT DONE: this negative control validates the repository gate, not computed contrast for every production text/background pair. Runtime computed contrast samples are in `computed-contrast.json` and the complete element-level findings are in `measured-findings.md`.
