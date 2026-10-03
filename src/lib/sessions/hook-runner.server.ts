/**
 * Spec 015 T060 / FR-F02 — session lifecycle hook runner (server only).
 *
 * Iterates the registered features that declare the phase, runs each hook with
 * a hard 2 s timeout, and applies the veto/best-effort contract:
 *
 *  - `before*` hooks may VETO by returning `{ok:false, code, message}`. The
 *    result is returned immediately (later hooks do not run). The message is
 *    the hook's own user-safe text — the runner never invents or forwards a
 *    raw error message.
 *  - A hook that throws or times out is logged via `console.warn` and does NOT
 *    fail the lifecycle — the runner continues.
 *  - `after*` hooks are best-effort: their result is ignored.
 */
import type {
  HookResult,
  SessionHookCtx,
  SessionHookPhase,
} from "./feature-registry";
import { getFeatures } from "./feature-registry";

export const HOOK_TIMEOUT_MS = 2000;

type AnyHook = (ctx: SessionHookCtx<unknown>) => Promise<HookResult>;

function isBeforePhase(phase: SessionHookPhase): boolean {
  return phase.startsWith("before");
}

async function runOne(
  featureId: string,
  phase: SessionHookPhase,
  hook: AnyHook,
  ctx: SessionHookCtx<unknown>,
): Promise<HookResult | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error(`timeout after ${HOOK_TIMEOUT_MS}ms`)),
        HOOK_TIMEOUT_MS,
      );
    });
    const result = await Promise.race([hook(ctx), timeout]);
    if (!result || typeof result !== "object" || !("ok" in result)) {
      console.warn(`[session-hooks] ${featureId}.${phase} returned an invalid result`);
      return undefined;
    }
    return result as HookResult;
  } catch (error) {
    // Log the diagnostic; never surface it. A veto carries its own safe message.
    console.warn(
      `[session-hooks] ${featureId}.${phase} failed:`,
      error instanceof Error ? error.message : error,
    );
    return undefined;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/**
 * Run the hooks registered for `phase`.
 *
 * Returns `{ok:false, code, message}` when a `before*` hook vetoes, otherwise
 * `{ok:true}`. Never throws: hook failures and timeouts are swallowed (warned).
 */
export async function runSessionHooks<S>(
  phase: SessionHookPhase,
  ctx: SessionHookCtx<S>,
): Promise<HookResult> {
  const before = isBeforePhase(phase);
  const hookCtx = { ...ctx, phase } as SessionHookCtx<unknown>;

  for (const feature of getFeatures()) {
    const hook = feature.hooks?.[phase] as AnyHook | undefined;
    if (!hook) continue;

    const result = await runOne(feature.id, phase, hook, hookCtx);
    if (!before) continue; // after* hooks are best-effort
    if (result && result.ok === false) return result; // veto — stop here
  }

  return { ok: true };
}
