/**
 * POST /api/public/seo-dispatch — fires GitHub `workflow_dispatch`.
 * GET  /api/public/seo-dispatch — diagnostics + CSRF token issuance.
 *
 * Hardening (Phase-5):
 *   - GET issues a `seo_csrf` cookie + echoes the token in JSON. The UI
 *     forwards it on POST via `x-csrf-token`. Strict SameSite blocks
 *     cross-site form-POSTs.
 *   - `SEO_DISPATCH_KEY` compared with a constant-time string compare.
 *   - Per-IP+session sliding-window throttle (5 / 60s).
 *   - Failure responses include the full request/response metadata
 *     (method, url, status, GitHub headers, rate-limit fields) for
 *     fast 404 / permission troubleshooting.
 */
import { createFileRoute } from "@tanstack/react-router";
import { parse as parseYaml } from "yaml";
import { z } from "zod";
import {
  resolveRepo,
  isCurrentSeoRepository, SEO_CANONICAL_REPOSITORY,
  validateDispatchKey,
  withRetry,
  timingSafeEqualStr,
  newCsrfToken,
  csrfCookie,
  verifyCsrf,
  rateLimit,
  callerKey,
  readCookie,
  DISPATCH_LIMIT,
  DISPATCH_WINDOW_MS,
} from "@/lib/seo-dispatch";

const Body = z.object({
  // The dispatch key may only start the SEO workflow on a plain branch name.
  // Both values used to come straight from the request body, so the key could
  // launch any workflow in the repository with the server's GitHub token.
  ref: z.string().regex(/^[A-Za-z0-9._\/-]{1,100}$/).default("main"),
  workflow: z.literal("seo.yml").default("seo.yml"),
  inputs: z.record(z.string(), z.string()).default({}),
});

const GH = "https://api.github.com";

/** Extract rate-limit metadata from a GitHub response (no token scopes exposed). */
function ghMeta(
  res: Response,
  req: { method: string; url: string },
  extra: Record<string, unknown> = {},
) {
  const h = res.headers;
  return {
    request: { method: req.method, url: req.url },
    response: {
      status: res.status,
      statusText: res.statusText,
      rateLimit: h.get("x-ratelimit-limit"),
      rateRemaining: h.get("x-ratelimit-remaining"),
      rateReset: h.get("x-ratelimit-reset"),
      rateUsed: h.get("x-ratelimit-used"),
      githubRequestId: h.get("x-github-request-id"),
    },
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

/** Normalize the declared inputs into the UI-editor schema. */
function describeInputs(schema: Record<string, any>) {
  return Object.entries(schema).map(([name, spec]) => ({
    name,
    type: (spec?.type as string) ?? "string",
    required: !!spec?.required,
    description: (spec?.description as string) ?? null,
    default: spec?.default ?? null,
    options: Array.isArray(spec?.options) ? spec.options : null,
  }));
}

export const Route = createFileRoute("/api/public/seo-dispatch")({
  server: {
    handlers: {
      // ---------------- GET (diagnostics + CSRF — admin or dispatch key only) ----------------
      GET: async ({ request }) => {
        const keyCheck = validateDispatchKey(process.env.SEO_DISPATCH_KEY);
        const suppliedKey =
          request.headers.get("x-seo-dispatch-key") ??
          request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ??
          "";
        const validKey =
          keyCheck.ok &&
          Boolean(process.env.SEO_DISPATCH_KEY) &&
          timingSafeEqualStr(suppliedKey, process.env.SEO_DISPATCH_KEY!);

        if (!validKey) {
          let isAdmin = false;
          try {
            const authHeader = request.headers.get("authorization") ?? "";
            const bearer = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
            if (bearer) {
              const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
              const { data: userRes } = await supabaseAdmin.auth.getUser(bearer);
              if (userRes?.user?.id) {
                const { assertAdmin } = await import("@/lib/staff-guard.server");
                await assertAdmin(userRes.user.id);
                isAdmin = true;
              }
            }
          } catch {
            isAdmin = false;
          }
          if (!isAdmin) {
            return new Response(
              JSON.stringify({ ok: false, error: "Unauthorized" }),
              { status: 401, headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store" } },
            );
          }
        }

        const repo = resolveRepo();
        const token = process.env.GITHUB_TOKEN;
        const url = new URL(request.url);
        // Only the SEO workflow on a plain branch name may be inspected.
        const rawRef = url.searchParams.get("ref") || "main";
        const ref = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/.test(rawRef) ? rawRef : "main";
        const workflow = "seo.yml";

        // Reuse existing CSRF cookie if present so repeat refreshes don't
        // invalidate the open tab; otherwise mint a new one.
        const existing = readCookie(request.headers.get("cookie"), "seo_csrf");
        const csrfToken = existing ?? newCsrfToken();
        const setCookie = existing ? null : csrfCookie(csrfToken);

        const env = {
          githubToken: !!token,
          repoCurrent: isCurrentSeoRepository(repo),
          expectedRepo: SEO_CANONICAL_REPOSITORY,
          githubRepository: !!repo,
          repoSource: process.env.GITHUB_REPOSITORY
            ? "GITHUB_REPOSITORY"
            : process.env.GITHUB_REPO
              ? "GITHUB_REPO"
              : null,
          seoDispatchKey: keyCheck.ok,
          seoDispatchKeyReason: keyCheck.ok ? null : keyCheck.reason,
        };

        const respond = (body: any, status = 200) => {
          const headers = new Headers({ "Content-Type": "application/json" });
          if (setCookie) headers.set("Set-Cookie", setCookie);
          return new Response(JSON.stringify(body), { status, headers });
        };

        if (!repo || !token) {
          return respond({ ok: false, env, csrfToken, error: "missing GITHUB_TOKEN or repo env" });
        }

        const headers = {
          Authorization: `Bearer ${token}`,
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
          "User-Agent": "ilwir-seo-dispatcher",
        };
        const fileUrl = `${GH}/repos/${repo}/contents/.github/workflows/${workflow}?ref=${encodeURIComponent(ref)}`;
        const fileRes = await fetch(fileUrl, { headers });
        const meta = ghMeta(fileRes, { method: "GET", url: fileUrl });
        let workflowOk = false;
        let dispatchOk = false;
        let inputSchema: ReturnType<typeof describeInputs> = [];
        if (fileRes.ok) {
          workflowOk = true;
          const f = await fileRes.json();
          const doc = parseYaml(atob(f.content));
          const cfg = readDispatchCfg(doc);
          if (cfg !== null) {
            dispatchOk = true;
            inputSchema = describeInputs(cfg?.inputs ?? {});
          }
        }
        return respond({
          ok:
            env.repoCurrent &&
            fileRes.ok &&
            env.githubToken &&
            env.githubRepository &&
            env.seoDispatchKey &&
            workflowOk &&
            dispatchOk,
          env,
          repo,
          ref,
          workflow,
          githubAccessStatus: fileRes.status,
          githubApiReadable: fileRes.ok,
          workflowOk,
          dispatchOk,
          allowedInputs: inputSchema.map((i) => i.name),
          inputSchema,
          csrfToken,
          throttle: { limit: DISPATCH_LIMIT, windowMs: DISPATCH_WINDOW_MS },
          github: meta,
        });
      },

      // ---------------- POST (dispatch) ----------------
      POST: async ({ request }) => {
        // 0. Throttle BEFORE auth so brute-forcing the key is also limited.
        const rl = rateLimit(callerKey(request));
        if (!rl.ok) {
          return Response.json(
            {
              ok: false,
              stage: "throttle",
              error: `rate limit: ${DISPATCH_LIMIT} requests / ${DISPATCH_WINDOW_MS / 1000}s`,
              retryAfterMs: rl.retryAfterMs,
            },
            { status: 429, headers: { "Retry-After": String(Math.ceil(rl.retryAfterMs / 1000)) } },
          );
        }

        // 1. CSRF — required so a 3rd-party site can't trigger a dispatch
        //    even if it somehow learned the key.
        const csrf = verifyCsrf(request);
        if (!csrf.ok) {
          return Response.json({ ok: false, stage: "csrf", error: csrf.reason }, { status: 403 });
        }

        const repo = resolveRepo();
        const token = process.env.GITHUB_TOKEN;
        const keyCheck = validateDispatchKey(process.env.SEO_DISPATCH_KEY);
        if (!token || !repo || !keyCheck.ok) {
          return Response.json(
            {
              ok: false,
              stage: "config",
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

        // 2. Constant-time key compare.
        const provided = request.headers.get("x-seo-dispatch-key") ?? "";
        if (!timingSafeEqualStr(provided, process.env.SEO_DISPATCH_KEY!)) {
          return new Response("Unauthorized", { status: 401 });
        }
        if (!isCurrentSeoRepository(repo)) {
          return Response.json({
            ok: false, stage: "repository",
            error: "Configured GitHub repository is stale. Update GITHUB_REPO to the current ILWIR repository before dispatching.",
          }, { status: 409 });
        }

        // 3. Body validation.
        const parsed = Body.safeParse(await request.json().catch(() => ({})));
        if (!parsed.success) {
          return Response.json(
            { ok: false, stage: "body", error: "invalid body", issues: parsed.error.issues },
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

        // 4. Preflight — load workflow YAML, confirm workflow_dispatch + validate inputs.
        const preUrl = `${GH}/repos/${repo}/contents/.github/workflows/${workflow}?ref=${encodeURIComponent(ref)}`;
        const pre = await fetch(preUrl, { headers });
        if (!pre.ok) {
          return Response.json(
            {
              ok: false,
              stage: "preflight",
              error: "cannot read workflow file",
              diagnostic: {
                repo,
                workflow,
                ref,
                ...ghMeta(pre, { method: "GET", url: preUrl }, { body: await pre.text() }),
              },
            },
            { status: 502 },
          );
        }
        const file = await pre.json();
        const doc: any = parseYaml(atob(file.content));
        const dispatchCfg = readDispatchCfg(doc);
        if (dispatchCfg === null) {
          return Response.json(
            {
              ok: false,
              stage: "preflight",
              error: "workflow has no workflow_dispatch trigger",
              diagnostic: { repo, workflow, ref },
            },
            { status: 400 },
          );
        }
        const schemaInputs: Record<
          string,
          { required?: boolean; type?: string; options?: string[] }
        > = dispatchCfg?.inputs ?? {};
        const unknown = Object.keys(inputs).filter((k) => !(k in schemaInputs));
        const missing = Object.entries(schemaInputs)
          .filter(([k, v]) => v?.required && !inputs[k]?.length)
          .map(([k]) => k);
        const choiceViolations = Object.entries(inputs)
          .filter(
            ([k, v]) =>
              Array.isArray(schemaInputs[k]?.options) && !schemaInputs[k]!.options!.includes(v),
          )
          .map(([k]) => k);
        if (unknown.length || missing.length || choiceViolations.length) {
          return Response.json(
            {
              ok: false,
              stage: "validate-inputs",
              error: "invalid inputs",
              unknown,
              missing,
              choiceViolations,
              allowed: Object.keys(schemaInputs),
              inputSchema: describeInputs(schemaInputs),
            },
            { status: 400 },
          );
        }

        // 5. Dispatch with 4-attempt 500ms→4s backoff on 429/5xx.
        const dispatchUrl = `${GH}/repos/${repo}/actions/workflows/${workflow}/dispatches`;
        const dispatched = await withRetry(async () => {
          const res = await fetch(dispatchUrl, {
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
              diagnostic: {
                repo,
                workflow,
                ref,
                ...ghMeta(dispatched.res, { method: "POST", url: dispatchUrl }, { body }),
              },
            },
            { status: 502 },
          );
        }

        // 6. Resolve the freshly-created run.
        await new Promise((r) => setTimeout(r, 1500));
        const runsUrl = `${GH}/repos/${repo}/actions/workflows/${workflow}/runs?event=workflow_dispatch&branch=${encodeURIComponent(ref)}&per_page=1`;
        const runsRes = await fetch(runsUrl, { headers });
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
          throttle: {
            remaining: rl.remaining,
            limit: DISPATCH_LIMIT,
            windowMs: DISPATCH_WINDOW_MS,
          },
          github: ghMeta(runsRes, { method: "GET", url: runsUrl }),
        });
      },
    },
  },
});
