/**
 * Turns admin-live-walk results.json into a triage list and a markdown report.
 * Reads only; writes docs/agentic/evidence/<dir>/REPORT.md.
 */
import fs from "node:fs";
import path from "node:path";

const dir = process.argv[2] ?? "docs/agentic/evidence/admin-walk-2026-10-29";
const raw = JSON.parse(fs.readFileSync(path.join(dir, "results.json"), "utf8"));
const rows = raw.routes;

const NOISE_ALERT = /^(close|dismiss)$/i;
const NOISE_NET = /__l5e\/trackevents/;
const httpErrors = (r) => (r.netFailures ?? []).filter((e) => /^\d{3} /.test(e) && !NOISE_NET.test(e));
const aborted = (r) => (r.netFailures ?? []).filter((e) => e.startsWith("FAILED") && !NOISE_NET.test(e));
const has = (r, re) => re.test((r.desktop?.textHead ?? "") + " " + (r.desktop?.h1 ?? ""));

const buckets = {
  crash: [],
  redirected: [],
  alert: [],
  blank: [],
  console: [],
  network: [],
  aborted: [],
  overflowDesktop: [],
  overflowMobile: [],
  noShell: [],
  retry: [],
};

for (const r of rows) {
  if (r.crash) buckets.crash.push(r);
  if (r.finalPath && r.finalPath !== r.route) buckets.redirected.push(r);
  const alerts = (r.desktop?.alerts ?? []).filter((a) => !NOISE_ALERT.test(a));
  if (alerts.length) buckets.alert.push({ ...r, alerts });
  if ((r.desktop?.textLen ?? 0) < 200) buckets.blank.push(r);
  if (r.consoleErrors?.length) buckets.console.push(r);
  if (httpErrors(r).length) buckets.network.push({ ...r, shown: httpErrors(r) });
  if (aborted(r).length) buckets.aborted.push({ ...r, shown: aborted(r) });
  if ((r.desktop?.overflow ?? 0) > 2) buckets.overflowDesktop.push(r);
  if ((r.mobile?.overflow ?? 0) > 2) buckets.overflowMobile.push(r);
  if (r.desktop && r.desktop.shell === false) buckets.noShell.push(r);
  if (r.desktop?.retry) buckets.retry.push(r);
}

const line = (r, extra = "") =>
  `- \`${r.route}\`${r.finalPath && r.finalPath !== r.route ? ` → \`${r.finalPath}\`` : ""} ${extra}`.trimEnd();

const out = [];
out.push(`# Admin live walk — ${raw.base}`, "");
out.push(`Ran ${raw.ranAt} · ${rows.length} routes · 1440×900 and 375×812 · signed in as a QA admin.`, "");
out.push("| bucket | routes |", "|---|---|");
for (const [k, v] of Object.entries(buckets)) out.push(`| ${k} | ${v.length} |`);
out.push("");

const section = (title, list, fmt) => {
  if (!list.length) return;
  out.push(`## ${title}`, "");
  for (const r of list) out.push(fmt(r));
  out.push("");
};

section("Crashed (no measurement)", buckets.crash, (r) => line(r, `— ${r.crash}`));
section("Redirected away", buckets.redirected, (r) => line(r));
section("Showed an alert to the operator", buckets.alert, (r) =>
  line(r, `— ${r.alerts.map((a) => JSON.stringify(a.slice(0, 120))).join(" / ")}`),
);
section("Almost empty main (<200 chars)", buckets.blank, (r) =>
  line(r, `— ${r.desktop?.textLen} chars, h1=${JSON.stringify(r.desktop?.h1 ?? "")}`),
);
section("Offered a Retry button", buckets.retry, (r) => line(r));
section("Console errors", buckets.console, (r) =>
  line(r, `\n${r.consoleErrors.map((e) => `  - ${e.slice(0, 200)}`).join("\n")}`),
);
section("Failed requests (4xx/5xx)", buckets.network, (r) =>
  line(r, `\n${r.shown.map((e) => `  - ${e}`).join("\n")}`),
);
section("Aborted requests (may be navigation races)", buckets.aborted, (r) =>
  line(r, `\n${r.shown.slice(0, 6).map((e) => `  - ${e}`).join("\n")}`),
);
section("Horizontal overflow at 1440", buckets.overflowDesktop, (r) =>
  line(r, `— +${r.desktop.overflow}px ${JSON.stringify(r.desktop.offenders)}`),
);
section("Horizontal overflow at 375", buckets.overflowMobile, (r) =>
  line(r, `— +${r.mobile.overflow}px ${JSON.stringify(r.mobile.offenders)}`),
);
section("Rendered without the admin shell", buckets.noShell, (r) => line(r));

fs.writeFileSync(path.join(dir, "REPORT.md"), out.join("\n"));
console.log(out.join("\n"));
