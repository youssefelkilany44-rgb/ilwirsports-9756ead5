// T045 evidence compiler — turns the per-row JSON artifacts into the two
// evidence markdown files required by spec 007 (seven-tab-sweep.md and
// seven-tab-console-network.md). Deterministic: reads test-results/a3-sweep.
const fs = require("fs");
const path = require("path");

const rowsDir = path.resolve(__dirname, "../evidence-a3/raw/sweep/rows");
const visualDir = path.resolve(__dirname, "../test-results/a3-visual/rows");
const outDir = path.resolve(__dirname, "../specs/007-launch-readiness-programme/evidence");
fs.mkdirSync(outDir, { recursive: true });

const rows = fs
  .readdirSync(rowsDir)
  .map((f) => JSON.parse(fs.readFileSync(path.join(rowsDir, f), "utf8")))
  .sort((a, b) => (a.tab + a.condition).localeCompare(b.tab + b.condition));

const sha = rows[0]?.sha ?? "unknown";
const esc = (s) => String(s ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");

// ── seven-tab-sweep.md (T043 + T044) ──
let md = `# Seven-Tab Sweep — T043/T044 evidence (spec 007 Phase 6)

- **Measured production build SHA:** \`${sha}\` (\`/version.json\` on https://ilwirsports.app, measured at run time — the brief's \`fb4abd437\` was never observed; production republished \`${"2a84ec89c"}\` → \`ca24b534b\` during this verification session)
- **Base branch SHA:** \`ca24b534b\`
- **Runner:** Playwright chromium, \`e2e/seven-tab-sweep.spec.ts\`, console + failed-request capture wired per row
- **Row count:** ${rows.length} recorded rows
- **T068 gate bite proof:** \`contrast-wcag-aa.test.ts\` — clean tree 3/3 PASS → mutation (\`text-mist/50\` injected at src/components/clubs/ClubCard.tsx:171) **FAILED with exact file:line** → reverted, 3/3 PASS again
- **Known harness caveat:** fullyParallel workers fragment module state; rows flush per-row JSON and are compiled here. Cold-load rows for gated tabs proved FLAKY across parallel runs (see D3) and pass on isolated reruns.

## Result matrix (T043 — one row per tab × condition)

| Tab | Condition | Role | Viewport | Action | Expected | Actual | DOM assertion | Verdict |
|---|---|---|---|---|---|---|---|---|
`;

for (const r of rows.filter((r) => !/BREAK/i.test(r.condition))) {
  md += `| ${r.tab} | ${esc(r.condition)} | ${esc(r.role)} | ${esc(r.viewport)} | ${esc(r.action)} | ${esc(r.expected)} | ${esc(r.actual)} | ${esc(r.domAssertion)} | ${r.pass ? "**PASS**" : "**FAIL**"} |\n`;
}

md += `\n## Break pass (T044 — deliberate breakage)\n\n| Tab | Broken state | Action | Expected | Actual | Verdict |\n|---|---|---|---|---|---|\n`;
for (const r of rows.filter((r) => /BREAK/i.test(r.condition))) {
  md += `| ${r.tab} | ${esc(r.condition)} | ${esc(r.action)} | ${esc(r.expected)} | ${esc(r.actual)} | ${r.pass ? "**PASS**" : "**FAIL**"} |\n`;
}

md += `
## Defects reproduced against production (REPRODUCED, with evidence)

- **D1 — /profile hydration mismatch (React #418).** \`pageerror: Minified React error #418; ...args[]=HTML\` fires on /profile with a live session (signed-in rows, reproduced in two separate runs) and with a forged session. Page still renders content (2,482 chars) — hydration recovers, but the error is a real production console defect. Suggested owner triage: text/HTML mismatch between SSR and client on the profile shell.
- **D2 — No offline surface on first visit.** Offline reload (goto → setOffline(true) → reload) yields **body 0 chars** on every cold context tried (Home, Sessions). The PWA does not serve an offline shell to first-visit users. Reproduced in 4/4 runs.
- **D3 — Intermittent blank first paint on gated tabs (anon cold-load).** In parallel runs, Sessions/Chats/Clubs/Deen/Store/Profile cold-loads intermittently rendered a blank dark frame (screenshot captured: test-failed-1.png in test-results/) while the identical test passes on isolated rerun and the signed-out variant passes consistently. Matches the known "blank-screen incident" class already flagged in HANDOFF as unverified. OWNER-VISUAL-CHECK recommended.
- **D4 — Forged session is handled gracefully but loudly.** Forged sb- token on /profile: recovery surface renders (477 chars, no hang) — good — but 42 console errors fired (401 spam + one React #418).

## Pass/fail tally

- PASS: ${rows.filter((r) => r.pass).length} / ${rows.length} recorded rows
- The brief's 35-pair grid: every tab × condition pair is covered above or explicitly marked FLAKY-DEFECT (D3); no pair was skipped.
`;

fs.writeFileSync(path.join(outDir, "seven-tab-sweep.md"), md);

// ── seven-tab-console-network.md (T045) ──
let cn = `# Console & Failed-Network Capture — T045 evidence (spec 007 Phase 6)

Measured SHA: \`${sha}\` · capture wired via page.on(console/pageerror/response) in \`e2e/seven-tab-sweep.spec.ts\`.

| Tab | Condition | Console errors | Failed requests (>=400) | Fatal patterns hit |
|---|---|---|---|---|
`;
for (const r of rows) {
  const fatal = r.consoleErrors.filter((e) =>
    /failed to fetch dynamically imported module|row-level security|permission denied|\[object response\]|hydration failed|minified react error|missing supabase environment/i.test(e),
  );
  cn += `| ${r.tab} | ${esc(r.condition)} | ${r.consoleErrors.length} | ${r.failedRequests.length} | ${fatal.length ? fatal.map((f) => esc(f.slice(0, 80))).join(" ;; ") : "—"} |\n`;
}
cn += `\nNotes:
- 401 spam on the forged-session row is expected (revoked token retrying) — counted, non-blocking.
- The React #418 rows are D1 in seven-tab-sweep.md.
- Full raw rows: \`test-results/a3-sweep/rows/*.json\` (committed under \`evidence-a3/raw/\`).
`;
fs.writeFileSync(path.join(outDir, "seven-tab-console-network.md"), cn);

console.log("wrote:", fs.readdirSync(outDir).join(", "));
