/**
 * 026 T044 — the sporting snapshot, server half.
 *
 * The function takes **no input**. That is the point: `user_id` cannot be
 * expressed, so a forged one cannot be ignored silently. `resolveActorId` is
 * still called so the same refusal applies if this ever grows a payload.
 *
 * Generation is owner-gated (provider + retention decision). Until it runs,
 * this returns `{ state: "none" }` and the card renders an honest empty state.
 */
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  SNAPSHOT_INPUT_SCHEMA,
  readOwnSnapshot,
  resolveActorId,
  type SnapshotReader,
  type SnapshotView,
} from "./companion-snapshot";

export const getMyCompanionSnapshot = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => SNAPSHOT_INPUT_SCHEMA.parse(data ?? {}))
  .handler(async ({ data, context }): Promise<SnapshotView> => {
    const { supabase, userId } = context as unknown as {
      userId: string;
      supabase: SnapshotReader;
    };
    const actor = resolveActorId(data, userId);
    return readOwnSnapshot(supabase, actor);
  });
