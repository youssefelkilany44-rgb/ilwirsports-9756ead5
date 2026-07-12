// Server function: admin uploads a new 1024×1024 PNG, we commit it to
// public/icon-1024.png on the repo discovered at build time, then trigger
// the regen-app-icons workflow. No GITHUB_REPOSITORY secret is used —
// owner/repo come from src/generated/repo-info.ts (baked by CI).
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { REPO_OWNER, REPO_NAME } from "@/generated/repo-info";

const InputSchema = z.object({
  // Base64-encoded PNG bytes (no data: prefix)
  pngBase64: z
    .string()
    .min(1024)
    .max(20 * 1024 * 1024),
  // Optional override (admin form auto-fills these from REPO_OWNER/REPO_NAME)
  owner: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-zA-Z0-9_.-]+$/)
    .optional(),
  repo: z
    .string()
    .min(1)
    .max(128)
    .regex(/^[a-zA-Z0-9_.-]+$/)
    .optional(),
  branch: z
    .string()
    .min(1)
    .max(128)
    .regex(/^[a-zA-Z0-9_./-]+$/)
    .optional(),
});

type GithubError = { ok: false; error: string };
type GithubOk = {
  ok: true;
  commitUrl: string;
  workflowRunsUrl: string;
  owner: string;
  repo: string;
  branch: string;
};

export const publishAppIcon = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => InputSchema.parse(input))
  .handler(async ({ data, context }): Promise<GithubOk | GithubError> => {
    const { supabase, userId } = context;

    // 1. Admin check via has_role()
    const { data: roleRow, error: roleErr } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", userId)
      .in("role", ["admin"])
      .maybeSingle();
    if (roleErr || !roleRow) {
      return { ok: false, error: "Forbidden: admin role required." };
    }

    // 2. Resolve owner/repo. Precedence:
    //    explicit input  >  generated repo-info (CI build)  >  GITHUB_REPOSITORY env
    const envRepo = process.env.GITHUB_REPOSITORY ?? "";
    const [envOwner, envName] = envRepo.includes("/") ? envRepo.split("/", 2) : ["", ""];
    const owner = data.owner ?? REPO_OWNER ?? envOwner ?? "";
    const repo = data.repo ?? REPO_NAME ?? envName ?? "";
    const branch = data.branch ?? process.env.GITHUB_REF_NAME ?? "main";
    if (!owner || !repo) {
      return {
        ok: false,
        error:
          "Repository not detected. Deploy via GitHub Actions to populate repo-info, set GITHUB_REPOSITORY, or pass {owner, repo} explicitly.",
      };
    }

    // 3. Token
    const token = process.env.GITHUB_APP_ICON_TOKEN;
    if (!token) {
      return {
        ok: false,
        error:
          "GITHUB_APP_ICON_TOKEN is not configured. Add a fine-grained PAT with contents:write + actions:write on this repo.",
      };
    }

    // 4. Validate PNG magic header (89 50 4E 47)
    const buf = Uint8Array.from(atob(data.pngBase64), (c) => c.charCodeAt(0));
    if (
      buf.length < 8 ||
      buf[0] !== 0x89 ||
      buf[1] !== 0x50 ||
      buf[2] !== 0x4e ||
      buf[3] !== 0x47
    ) {
      return { ok: false, error: "Uploaded file is not a valid PNG." };
    }

    const api = `https://api.github.com/repos/${owner}/${repo}`;
    const headers = {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "ilwir-app-icon-publisher",
    } as const;

    // 5. Get current SHA of public/icon-1024.png (if any) so we can update it
    let existingSha: string | undefined;
    const getRes = await fetch(
      `${api}/contents/public/icon-1024.png?ref=${encodeURIComponent(branch)}`,
      { headers },
    );
    if (getRes.ok) {
      const cur = (await getRes.json()) as { sha?: string };
      existingSha = cur.sha;
    } else if (getRes.status !== 404) {
      return {
        ok: false,
        error: `GitHub contents GET failed (${getRes.status}): ${await getRes.text()}`,
      };
    }

    // 6. PUT the new icon
    const putRes = await fetch(`${api}/contents/public/icon-1024.png`, {
      method: "PUT",
      headers,
      body: JSON.stringify({
        message: `chore: update app icon (admin upload by ${userId.slice(0, 8)})`,
        content: data.pngBase64,
        branch,
        ...(existingSha ? { sha: existingSha } : {}),
      }),
    });
    if (!putRes.ok) {
      return {
        ok: false,
        error: `GitHub commit failed (${putRes.status}): ${await putRes.text()}`,
      };
    }
    const putJson = (await putRes.json()) as {
      commit?: { html_url?: string };
    };

    // 7. Trigger regen-app-icons workflow (push to main also triggers it, but
    //    explicit dispatch lets the admin opt into building iOS too)
    const dispatchRes = await fetch(`${api}/actions/workflows/regen-app-icons.yml/dispatches`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        ref: branch,
        inputs: { build_android: "true", build_ios: "false" },
      }),
    });
    if (!dispatchRes.ok && dispatchRes.status !== 204) {
      return {
        ok: false,
        error: `Workflow dispatch failed (${dispatchRes.status}): ${await dispatchRes.text()}`,
      };
    }

    return {
      ok: true,
      commitUrl: putJson.commit?.html_url ?? `https://github.com/${owner}/${repo}`,
      workflowRunsUrl: `https://github.com/${owner}/${repo}/actions/workflows/regen-app-icons.yml`,
      owner,
      repo,
      branch,
    };
  });

// Admin-only: exposes whether the GitHub publishing token is wired and which
// repo we'd commit to. Gated by requireSupabaseAuth + admin role check so
// unauthenticated callers can't probe server config.
export const getRepoInfo = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const { data: roleRow, error: roleErr } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", userId)
      .in("role", ["admin"])
      .maybeSingle();
    if (roleErr || !roleRow) {
      throw new Response("Forbidden: admin role required.", { status: 403 });
    }
    return {
      owner: REPO_OWNER,
      repo: REPO_NAME,
      hasToken: !!process.env.GITHUB_APP_ICON_TOKEN,
    };
  });
