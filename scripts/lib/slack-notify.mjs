#!/usr/bin/env node
/**
 * Slack notifier for DB migration phases.
 *
 * No-op when SLACK_DB_MIGRATION_WEBHOOK is unset, so local runs stay quiet.
 *
 * Usage:
 *   import { notifyStart, notifyEnd, withPhase } from "./lib/slack-notify.mjs";
 *   const ctx = await notifyStart("RLS policy restore");
 *   try { ... await notifyEnd(ctx, { ok: true, summary: "299 policies applied" }); }
 *   catch (e) { await notifyEnd(ctx, { ok: false, summary: e.message }); throw e; }
 *
 *   // or:
 *   await withPhase("ownership reassignment", async () => { ... });
 */

const WEBHOOK = process.env.SLACK_DB_MIGRATION_WEBHOOK;

function runUrl() {
  const { GITHUB_SERVER_URL, GITHUB_REPOSITORY, GITHUB_RUN_ID } = process.env;
  if (GITHUB_SERVER_URL && GITHUB_REPOSITORY && GITHUB_RUN_ID) {
    return `${GITHUB_SERVER_URL}/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}`;
  }
  return null;
}

async function post(payload) {
  if (!WEBHOOK) return;
  try {
    await fetch(WEBHOOK, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch (e) {
    console.error(`[slack-notify] post failed: ${e?.message ?? e}`);
  }
}

export async function notifyStart(phase, extra = {}) {
  const startedAt = Date.now();
  const url = runUrl();
  await post({
    text: `:arrow_forward: *DB migration started:* ${phase}`,
    blocks: [
      { type: "section", text: { type: "mrkdwn", text: `:arrow_forward: *${phase}* started` } },
      ...(url
        ? [{ type: "context", elements: [{ type: "mrkdwn", text: `<${url}|workflow run>` }] }]
        : []),
      ...(extra.note
        ? [{ type: "context", elements: [{ type: "mrkdwn", text: extra.note }] }]
        : []),
    ],
  });
  return { phase, startedAt };
}

export async function notifyEnd(ctx, { ok, summary, findings = [] } = {}) {
  const duration = ctx?.startedAt ? `${Math.round((Date.now() - ctx.startedAt) / 1000)}s` : "?";
  const emoji = ok ? ":white_check_mark:" : ":rotating_light:";
  const url = runUrl();
  const top = (findings || []).slice(0, 5);
  await post({
    text: `${emoji} *${ctx?.phase ?? "DB phase"}* ${ok ? "succeeded" : "FAILED"} (${duration})`,
    blocks: [
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: `${emoji} *${ctx?.phase ?? "DB phase"}* ${ok ? "succeeded" : "FAILED"} — ${duration}`,
        },
      },
      ...(summary
        ? [{ type: "section", text: { type: "mrkdwn", text: `*Summary:* ${summary}` } }]
        : []),
      ...(top.length
        ? [
            {
              type: "section",
              text: {
                type: "mrkdwn",
                text: "*Top findings:*\n```" + top.map((f) => `• ${f}`).join("\n") + "```",
              },
            },
          ]
        : []),
      ...(url
        ? [{ type: "context", elements: [{ type: "mrkdwn", text: `<${url}|workflow run>` }] }]
        : []),
    ],
  });
}

export async function withPhase(phase, fn) {
  const ctx = await notifyStart(phase);
  try {
    const result = await fn();
    await notifyEnd(ctx, { ok: true, summary: result?.summary, findings: result?.findings });
    return result;
  } catch (e) {
    await notifyEnd(ctx, { ok: false, summary: e?.message ?? String(e) });
    throw e;
  }
}
