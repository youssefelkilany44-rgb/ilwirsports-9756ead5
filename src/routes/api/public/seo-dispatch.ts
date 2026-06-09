/**
 * POST /api/public/seo-dispatch
 *   Triggers the SEO Tests workflow via GitHub `workflow_dispatch`.
 *
 * GET  /api/public/seo-dispatch
 *   Returns a diagnostics JSON used by the admin "SEO Dispatch" page —
 *   tells you which env vars are wired, whether the repo + workflow are
 *   reachable, and whether `workflow_dispatch` is declared on the ref.
 *
 * Env (compat): `GITHUB_REPO` is accepted as a synonym for the canonical
 * `GITHUB_REPOSITORY`. `SEO_DISPATCH_KEY` is a custom shared secret (≥16
 * chars). All three are read inside the handler so they bind at call time.
 */
import { createFileRoute } from "@tanstack/react-router";
import { parse as parseYaml } from "yaml";
import { z } from "zod";
import {
  resolveRepo,
  validateDispatchKey,
  withRetry,
} from "@/lib/seo-dispatch";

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

function readDispatchCfg(doc: any) {
  const on = doc?.on;
  if (on && typeof on === "object" && "workflow_dispatch" in on) return on.workflow_dispatch ?? {};
  if (on === "workflow_dispatch") return {};
  if (Array.isArray(on) && on.includes("workflow_dispatch")) return {};
  return null;
}

export const Route = createFileRoute("/api/public/seo-dispatch")({
  server: {
    handlers: {
      // ---------------- GET (diagnostics) ----------------
      GET: async ({ request }) => {
        const repo = resolveRepo();
        const token = process.env.GITHUB_TOKEN;
        const keyCheck = validateDispatchKey(process.env.SEO_DISPATCH_KEY);
        const ref = new URL(request.url).searchParams.get("ref") || "main";
        const workflow = new URL(request.url).searchParams.get("workflow") || "seo.yml";

        const env = {
          githubToken: !!token,
          githubRepository: !!repo,
          repoSource: process.env.GITHUB_REPOSITORY
            ? "GITHUB_REPOSITORY"
            : process.env.GITHUB_REPO
            ? "GITHUB_REPO"
            : null,
          seoDispatchKey: keyCheck.ok,
          seoDispatchKeyReason: keyCheck.ok ? null : keyCheck.reason,
        };

        if (!repo || !token) {
          return Response.json({ ok: false, env, error: "missing GITHUB_TOKEN or repo env" }, { status: 200 });
        }

        const headers = {
          Authorization: `Bearer ${token}`,
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
          "User-Agent": "ilwir-seo-dispatcher",
        };
        const fileRes = await fetch(
          `${GH}/repos/${repo}/contents/.github/workflows/${workflow}?ref=${encodeURIComponent(ref)}`,
          { headers },
        );
        const ghDiag = diag(fileRes);
        let workflowOk = false;
        let dispatchOk = false;
        let allowedInputs: string[] = [];
        if (fileRes.ok) {
          workflowOk = true;
          const f = await fileRes.json();
          const doc = parseYaml(atob(f.content));
          const cfg = readDispatchCfg(doc);
          if (cfg !== null) {
            dispatchOk = true;
            allowedInputs = Object.keys(cfg?.inputs ?? {});
          }
        }
        return Response.json({
          ok: env.githubToken && env.githubRepository && env.seoDispatchKey && workflowOk && dispatchOk,
          env,
          repo,
          ref,
          workflow,
          workflowOk,
          dispatchOk,
          allowedInputs,
          github: ghDiag,
        });
      },

      // ---------------- POST (dispatch) ----------------
      POST: async ({ request }) => {
        const repo = resolveRepo();
        const token = process.env.GITHUB_TOKEN;
        const keyCheck = validateDispatchKey(process.env.SEO_DISPATCH_KEY);
        if (!token || !repo || !keyCheck.ok) {
          return Response.json(
            {
              ok: false,
              error: "server not configured",
              missing: {
                GITHUB_TOKEN: !token,
                GITHUB_REPOSITORY_or_GITHUB_REPO: !repo,
                SEO_DISPATCH_KEY: !keyCheck.ok ? keyCheck.reason : false,
              },
            },
            { status: 500 },
          );
        }
        if (request.headers.get("x-seo-dispatch-key") !== process.env.SEO_DISPATCH_KEY) {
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
            {
              ok: false,
              stage: "preflight",
              error: `cannot read workflow file`,
              diagnostic: { repo, workflow, ref, ...diag(pre, { body: await pre.text() }) },
            },
            { status: 502 },
          );
        }
        const file = await pre.json();
        const doc: any = parseYaml(atob(file.content));
        const dispatchCfg = readDispatchCfg(doc);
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

        // 2. Dispatch with 4-attempt 500ms→4s backoff on 429/5xx.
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
          repo,
          workflow,
          ref,
          runUrl: run?.html_url ?? null,
          runId: run?.id ?? null,
          runName: run?.name ?? workflow,
          status: run?.status ?? "queued",
        });
      },
    },
  },
});
