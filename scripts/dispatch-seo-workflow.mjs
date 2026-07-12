#!/usr/bin/env node
/**
 * Trigger the SEO scan workflow via GitHub's workflow_dispatch API.
 *
 *   GITHUB_TOKEN=ghp_xxx node scripts/dispatch-seo-workflow.mjs \
 *     --repo owner/name [--ref main] [--workflow seo.yml] \
 *     [--only "/sports-malaysia,/blog,/tournament/*,/u/*"]
 *
 * Performs a preflight that fetches the workflow definition and asserts
 * `on.workflow_dispatch` is declared on the target ref — fails fast with
 * a precise error instead of the opaque 404 the dispatch endpoint emits.
 *
 * On any 404, logs the resolved repo, workflow filename, ref, and token
 * scopes (`x-oauth-scopes` header) so the failure is diagnosable from a
 * single line of CI output. On success prints the Actions run URL.
 */
import { argv, env, exit } from "node:process";
import { parseArgs } from "node:util";
import { parse as parseYaml } from "yaml";

const { values: a } = parseArgs({
  args: argv.slice(2),
  options: {
    repo: { type: "string" },
    ref: { type: "string", default: "main" },
    workflow: { type: "string", default: "seo.yml" },
    only: { type: "string", default: "" },
  },
});

const repo = a.repo ?? env.GITHUB_REPOSITORY ?? env.GITHUB_REPO;
const token = env.GITHUB_TOKEN;
if (!repo || !token) {
  console.error(
    "Need --repo owner/name (or GITHUB_REPOSITORY / GITHUB_REPO) and GITHUB_TOKEN env var",
  );
  exit(2);
}
const api = `https://api.github.com/repos/${repo}`;
const headers = {
  Authorization: `Bearer ${token}`,
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
  "User-Agent": "ilwir-seo-dispatcher",
};

function diag(res, extra = {}) {
  console.error(
    JSON.stringify(
      {
        repo,
        workflow: a.workflow,
        ref: a.ref,
        status: res.status,
        tokenScopes: res.headers.get("x-oauth-scopes") ?? "(none/fine-grained)",
        acceptedScopes: res.headers.get("x-accepted-oauth-scopes") ?? null,
        rateRemaining: res.headers.get("x-ratelimit-remaining"),
        ...extra,
      },
      null,
      2,
    ),
  );
}

/** Preflight: fetch the workflow file from the ref and parse `on:`. */
export async function preflight(
  { repo, ref, workflow, headers } = { repo, ref: a.ref, workflow: a.workflow, headers },
) {
  const url = `https://api.github.com/repos/${repo}/contents/.github/workflows/${workflow}?ref=${encodeURIComponent(ref)}`;
  const res = await fetch(url, { headers });
  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      reason: `cannot read workflow file (${res.status})`,
      res,
    };
  }
  const body = await res.json();
  const yaml = Buffer.from(body.content, "base64").toString("utf8");
  const doc = parseYaml(yaml);
  const on = doc?.on;
  const hasDispatch =
    on === "workflow_dispatch" ||
    (Array.isArray(on) && on.includes("workflow_dispatch")) ||
    (on && typeof on === "object" && "workflow_dispatch" in on);
  return hasDispatch
    ? { ok: true, inputs: on?.workflow_dispatch?.inputs ?? {} }
    : { ok: false, reason: "workflow has no workflow_dispatch trigger" };
}

async function main() {
  const pre = await preflight({ repo, ref: a.ref, workflow: a.workflow, headers });
  if (!pre.ok) {
    console.error(`[preflight] ${pre.reason}`);
    if (pre.res) diag(pre.res);
    exit(1);
  }
  const dispatchRes = await fetch(`${api}/actions/workflows/${a.workflow}/dispatches`, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ ref: a.ref, inputs: a.only ? { only: a.only } : {} }),
  });
  if (dispatchRes.status !== 204) {
    const text = await dispatchRes.text();
    console.error(`[dispatch] failed`);
    diag(dispatchRes, { body: text });
    exit(1);
  }
  // Find the run we just kicked off.
  await new Promise((r) => setTimeout(r, 2000));
  const runs = await fetch(
    `${api}/actions/workflows/${a.workflow}/runs?event=workflow_dispatch&branch=${encodeURIComponent(a.ref)}&per_page=1`,
    { headers },
  ).then((r) => r.json());
  const run = runs?.workflow_runs?.[0];
  if (run?.html_url) console.log(`Run URL: ${run.html_url}`);
  else console.log("Dispatched (run URL will appear shortly in Actions).");
}

// Only run when invoked directly, so the file can also be imported by tests.
if (import.meta.url === `file://${argv[1]}`) {
  main().catch((e) => {
    console.error(e);
    exit(1);
  });
}
