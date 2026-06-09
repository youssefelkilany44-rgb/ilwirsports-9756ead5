/**
 * POST /api/public/seo-dispatch
 *
 * Server-side trigger for the SEO Tests workflow via GitHub's
 * `workflow_dispatch` API. Keeps the `GITHUB_TOKEN` out of the browser.
 *
 * Request:
 *   { ref?: string, workflow?: string, inputs?: Record<string, string> }
 *
 * Behaviour:
 *  1. Validates inputs against the workflow's declared `inputs` schema.
 *  2. Preflights the workflow file at the target ref and confirms
 *     `on.workflow_dispatch` is declared (avoids the opaque 404).
 *  3. Dispatches with exponential backoff retry on transient 5xx / 429,
 *     re-using the same ref/workflow/inputs every attempt.
 *  4. Resolves the newly-created run and returns its `html_url`.
 *
 * Auth: requires `x-seo-dispatch-key` header to match `SEO_DISPATCH_KEY`
 * env. Both `GITHUB_TOKEN` and `GITHUB_REPOSITORY` (owner/name) env vars
 * must be set on the server.
 */
import { createFileRoute } from "@tanstack/react-router";
import { parse as parseYaml } from "yaml";
import { z } from "zod";

const Body = z.object({
  ref: z.string().min(1).default("main"),
  workflow: z.string().min(1).default("seo.yml"),
  inputs: z.record(z.string(), z.string()).default({}),
});

const GH = "https://api.github.com";

function diag(res: Response, extra: Record<string, unknown> = {}) {
  return {
    status: res.status,
    tokenScopes: res.headers.get("x-oauth-scopes") ?? "(none / fine-grained PAT)",
    acceptedScopes: res.headers.get("x-accepted-oauth-scopes") ?? null,
    rateRemaining: res.headers.get("x-ratelimit-remaining"),
    ...extra,
  };
}

async function withRetry<T>(
  fn: () => Promise<{ res: Response; value?: T }>,
  { attempts = 4, baseMs = 500 } = {},
): Promise<{ res: Response; value?: T; attempt: number }> {
  let last!: { res: Response; value?: T };
  for (let attempt = 1; attempt <= attempts; attempt++) {
    last = await fn();
    const s = last.res.status;
    const transient = s === 429 || (s >= 500 && s <= 599);
    if (!transient) return { ...last, attempt };
    if (attempt < attempts) {
      await new Promise((r) => setTimeout(r, baseMs * 2 ** (attempt - 1)));
    }
  }
  return { ...last, attempt: attempts };
}

export const Route = createFileRoute("/api/public/seo-dispatch")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const key = process.env.SEO_DISPATCH_KEY;
        const token = process.env.GITHUB_TOKEN;
        const repo = process.env.GITHUB_REPOSITORY;
        if (!key || !token || !repo) {
          return Response.json(
            { ok: false, error: "server not configured (need GITHUB_TOKEN, GITHUB_REPOSITORY, SEO_DISPATCH_KEY)" },
            { status: 500 },
          );
        }
        if (request.headers.get("x-seo-dispatch-key") !== key) {
          return new Response("Unauthorized", { status: 401 });
        }
        const parsed = Body.safeParse(await request.json().catch(() => ({})));
        if (!parsed.success) {
          return Response.json(
            { ok: false, error: "invalid body", issues: parsed.error.issues },
            { status: 400 },
          );
        }
        const { ref, workflow, inputs } = parsed.data;
        const headers = {
          Authorization: `Bearer ${token}`,
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
          "User-Agent": "ilwir-seo-dispatcher",
        };

        // 1. Preflight — load workflow YAML, confirm workflow_dispatch + validate inputs.
        const pre = await fetch(
          `${GH}/repos/${repo}/contents/.github/workflows/${workflow}?ref=${encodeURIComponent(ref)}`,
          { headers },
        );
        if (!pre.ok) {
          return Response.json(
            { ok: false, stage: "preflight", error: `cannot read workflow file`, diagnostic: { repo, workflow, ref, ...diag(pre, { body: await pre.text() }) } },
            { status: 502 },
          );
        }
        const file = await pre.json();
        const yaml = atob(file.content);
        const doc: any = parseYaml(yaml);
        const on = doc?.on;
        const dispatchCfg =
          on && typeof on === "object" && "workflow_dispatch" in on
            ? on.workflow_dispatch
            : on === "workflow_dispatch" || (Array.isArray(on) && on.includes("workflow_dispatch"))
            ? {}
            : null;
        if (dispatchCfg === null) {
          return Response.json(
            { ok: false, stage: "preflight", error: "workflow has no workflow_dispatch trigger", diagnostic: { repo, workflow, ref } },
            { status: 400 },
          );
        }
        const schemaInputs: Record<string, { required?: boolean; type?: string }> = dispatchCfg?.inputs ?? {};
        const unknown = Object.keys(inputs).filter((k) => !(k in schemaInputs));
        const missing = Object.entries(schemaInputs)
          .filter(([k, v]) => v?.required && !(k in inputs))
          .map(([k]) => k);
        if (unknown.length || missing.length) {
          return Response.json(
            { ok: false, stage: "validate-inputs", error: "invalid inputs", unknown, missing, allowed: Object.keys(schemaInputs) },
            { status: 400 },
          );
        }

        // 2. Dispatch with retry, identical body each attempt.
        const dispatched = await withRetry(async () => {
          const res = await fetch(`${GH}/repos/${repo}/actions/workflows/${workflow}/dispatches`, {
            method: "POST",
            headers: { ...headers, "Content-Type": "application/json" },
            body: JSON.stringify({ ref, inputs }),
          });
          return { res };
        });
        if (dispatched.res.status !== 204) {
          const body = await dispatched.res.text();
          return Response.json(
            {
              ok: false,
              stage: "dispatch",
              error: `GitHub dispatch failed (${dispatched.res.status})`,
              attempts: dispatched.attempt,
              diagnostic: { repo, workflow, ref, ...diag(dispatched.res, { body }) },
            },
            { status: 502 },
          );
        }

        // 3. Resolve the freshly-created run.
        await new Promise((r) => setTimeout(r, 1500));
        const runsRes = await fetch(
          `${GH}/repos/${repo}/actions/workflows/${workflow}/runs?event=workflow_dispatch&branch=${encodeURIComponent(ref)}&per_page=1`,
          { headers },
        );
        const runs = runsRes.ok ? await runsRes.json() : { workflow_runs: [] };
        const run = runs?.workflow_runs?.[0];
        return Response.json({
          ok: true,
          attempts: dispatched.attempt,
          runUrl: run?.html_url ?? null,
          runId: run?.id ?? null,
          status: run?.status ?? "queued",
        });
      },
    },
  },
});
