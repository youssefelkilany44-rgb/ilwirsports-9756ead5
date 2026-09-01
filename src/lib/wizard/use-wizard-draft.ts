/**
 * useWizardDraft — C6 hook: one draft brain for every wizard (T120).
 *
 * Guarantees (contracts/module-contracts.md C6):
 *  1. back() never discards entered data (FR-111, FR-119b) — data lives in
 *     one state object; back() only decrements the step.
 *  2. resume() reads SERVER state via loadWizardDraft (FR-112, research R5) —
 *     never localStorage. The underlying table comes from migration M4.
 *  3. A failed final submit leaves the draft (FR-116) — clearing is an
 *     explicit success-path call, not an automatic one.
 *
 * Persistence follows the repo's server-fn convention: `useServerFn(fn)`
 * in the calling component, the returned wrapper called with { data }.
 * Calls are fire-and-forget — a failed save must not block typing; the
 * server row is the recovery path, not a transaction guard.
 */
import { useCallback, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import type { ZodSchema } from "zod";
import {
  saveWizardDraft,
  loadWizardDraft,
  clearWizardDraft,
} from "@/lib/wizard/drafts.functions";

export function useWizardDraft<T>(key: string, schema: ZodSchema<T>) {
  const save = useServerFn(saveWizardDraft);
  const load = useServerFn(loadWizardDraft);
  const clear = useServerFn(clearWizardDraft);

  const [step, setStep] = useState(0);
  const [data, setData] = useState<Partial<T>>({});
  // Newest values win; the ref lets persistence fire without stale closures.
  const latest = useRef({ step, data });

  const persist = useCallback(() => {
    save({
      data: {
        wizard_key: key,
        step_index: latest.current.step,
        data: latest.current.data as Record<string, unknown>,
      },
    }).catch(() => {
      /* FR-116: keep local state; the draft is still recoverable via resume()
         once the connection returns. Swallowing keeps typing fluid. */
    });
  }, [key, save]);

  const update = useCallback(
    (patch: Partial<T>) => {
      setData((d) => {
        latest.current = { ...latest.current, data: { ...d, ...patch } };
        return latest.current.data;
      });
      persist();
    },
    [persist],
  );

  const next = useCallback(() => {
    // next() is gated on schema validity (C6 signature).
    if (schema.safeParse(latest.current.data).success === false) return false;
    setStep((s) => {
      latest.current = { ...latest.current, step: s + 1 };
      return s + 1;
    });
    persist();
    return true;
  }, [persist, schema]);

  /** FR-111: back() never discards entered data — it only decrements. */
  const back = useCallback(() => {
    setStep((s) => {
      latest.current = { ...latest.current, step: Math.max(0, s - 1) };
      return Math.max(0, s - 1);
    });
    persist();
  }, [persist]);

  /** FR-112: server-backed resume — survives browser close. */
  const resume = useCallback(async (): Promise<Partial<T> | null> => {
    // Cast: the Start serializer erases the payload's inner types.
    const draft = (await load({ data: { wizard_key: key } })) as {
      step?: number;
      data?: Partial<T>;
    } | null;
    if (
      !draft ||
      !draft.data ||
      typeof draft.step !== "number" ||
      !Number.isFinite(draft.step)
    ) {
      return null;
    }
    const safeStep = Math.max(0, Math.floor(draft.step));
    latest.current = { step: safeStep, data: draft.data as Partial<T> };
    setStep(safeStep);
    setData(draft.data as Partial<T>);
    return draft.data as Partial<T>;
  }, [key, load]);

  /** FR-116: called ONLY on successful final submit — never on failure. */
  const complete = useCallback(async () => {
    await clear({ data: { wizard_key: key } });
  }, [key, clear]);

  return { step, data, update, next, back, resume, complete };
}
