// ===== Session co-host read model (SB-C) =====
//
// Host-only read of who currently holds co-host powers for a session, plus the
// list of joined/attended participants the host can pick from. Read-only: the
// grant/revoke writes live in sessions.functions.ts. Returns only display
// fields (user_id, display_name, avatar_url) — never email, phone or private
// profile data.

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const ListSessionCoHostsInput = z.object({
  sessionId: z.string().uuid(),
});

export type SessionCoHostPerson = {
  user_id: string;
  display_name: string | null;
  avatar_url: string | null;
};

export type SessionCoHostsResult = {
  coHosts: SessionCoHostPerson[];
  candidates: SessionCoHostPerson[];
};

type ReadContext = { userId: string };

// Minimal structural view of the privileged client used by this module.
type AdminQuery = {
  select: (cols: string) => AdminQuery;
  eq: (col: string, val: unknown) => AdminQuery;
  in: (col: string, vals: unknown[]) => AdminQuery;
  is: (col: string, val: null) => AdminQuery;
  maybeSingle: () => Promise<{ data: unknown; error: { message: string } | null }>;
  then: PromiseLike<{ data: unknown; error: { message: string } | null }>["then"];
};
export type AdminClient = { from: (table: string) => AdminQuery };

/**
 * Testable core. Takes the privileged client explicitly so unit tests can inject
 * a mock. Non-hosts get a FORBIDDEN error (never a silent empty list), so the
 * UI can show the refusal instead of pretending there is no co-host data.
 */
export async function listSessionCoHostsCore(
  supabaseAdmin: AdminClient,
  input: { sessionId: string },
  context: ReadContext,
): Promise<SessionCoHostsResult> {
  const { sessionId } = ListSessionCoHostsInput.parse(input);
  if (!context?.userId) throw new Error("Sign in required");

  const { data: sessionRow, error: sessionError } = await supabaseAdmin
    .from("sessions")
    .select("id, host_id")
    .eq("id", sessionId)
    .maybeSingle();
  if (sessionError) throw new Error(sessionError.message);
  const session = sessionRow as { id: string; host_id: string } | null;
  if (!session) throw new Error("Session not found");
  if (session.host_id !== context.userId) {
    throw new Error("FORBIDDEN: Only the session host can manage co-hosts.");
  }

  const { data: coRows, error: coError } = await supabaseAdmin
    .from("session_co_hosts")
    .select("user_id")
    .eq("session_id", sessionId)
    .is("revoked_at", null);
  if (coError) throw new Error(coError.message);

  const { data: partRows, error: partError } = await supabaseAdmin
    .from("session_participants")
    .select("user_id")
    .eq("session_id", sessionId)
    .in("status", ["joined", "attended"]);
  if (partError) throw new Error(partError.message);

  const coIds = new Set<string>(
    ((coRows ?? []) as Array<{ user_id: string }>).map((r) => r.user_id),
  );
  const candidateIds = Array.from(
    new Set(
      ((partRows ?? []) as Array<{ user_id: string }>)
        .map((r) => r.user_id)
        .filter((id) => !!id && id !== session.host_id && !coIds.has(id)),
    ),
  );
  const personIds = Array.from(new Set([...coIds, ...candidateIds]));

  const profileById = new Map<string, SessionCoHostPerson>();
  if (personIds.length) {
    const { data: profiles, error: profileError } = await supabaseAdmin
      .from("profiles")
      .select("id, display_name, avatar_url")
      .in("id", personIds);
    if (profileError) throw new Error(profileError.message);
    for (const p of (profiles ?? []) as Array<{
      id: string;
      display_name: string | null;
      avatar_url: string | null;
    }>) {
      profileById.set(p.id, {
        user_id: p.id,
        display_name: p.display_name ?? null,
        avatar_url: p.avatar_url ?? null,
      });
    }
  }
  const toPerson = (id: string): SessionCoHostPerson =>
    profileById.get(id) ?? { user_id: id, display_name: null, avatar_url: null };

  return {
    coHosts: Array.from(coIds).map(toPerson),
    candidates: candidateIds.map(toPerson),
  };
}

export const listSessionCoHosts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { sessionId: string }) => ListSessionCoHostsInput.parse(d))
  .handler(async ({ data, context }) => {
    const { userId } = context as { userId: string };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return listSessionCoHostsCore(supabaseAdmin as unknown as AdminClient, data, { userId });
  });
