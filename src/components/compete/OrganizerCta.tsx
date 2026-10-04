/**
 * OrganizerCta — show the create control to people who may actually create,
 * and explain the path to everyone else.
 *
 * /tournaments rendered a "Create" button for every visitor, including signed-
 * out ones, and /leagues rendered no create affordance at all — so the two
 * surfaces answered the same question ("who makes these?") in two wrong and
 * opposite ways. Neither told a member how to become someone who can.
 *
 * The capability comes from the server (`getMyOrganizerCapability`), never from
 * a client-side guess. A failure — signed out, offline, server error — resolves
 * to "cannot organize", which shows the explainer rather than a button that
 * would throw on submit. The server gate in organizer-capability.ts is the real
 * boundary; this only decides what the page offers.
 */
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getMyOrganizerCapability } from "@/lib/organizer.functions";
import { useAuth } from "@/lib/auth";
import { CompeteGuide } from "@/components/compete/CompeteGuide";

export function useOrganizerCapability() {
  const fetchCapability = useServerFn(getMyOrganizerCapability);
  // T084 — signed-out pages make no authed calls: guests cannot organize,
  // so the capability query never fires for them (same visible outcome,
  // zero 401s).
  const { user } = useAuth();
  const { data } = useQuery({
    queryKey: ["organizer-capability"],
    enabled: !!user,
    queryFn: async () => {
      try {
        return (await fetchCapability()) as unknown;
      } catch {
        // Guests hit the auth middleware here. Not being allowed to ask is the
        // same answer as being told no.
        return null;
      }
    },
    staleTime: 60_000,
  });

  // Read the answer strictly. A failed server function does not reject here —
  // src/server.ts converts it into an HTTP 200 carrying
  // `{ fallback: true, error: "SERVER_FN_TRANSIENT_FAILURE", ... }`, so a
  // try/catch never fires and `data` is an object with no capability fields at
  // all. Requiring `=== true` means a transient failure reads as "cannot
  // organize" instead of inheriting whatever shape the fallback happens to have.
  const row = data as { canOrganize?: unknown; isAdmin?: unknown } | null | undefined;
  return {
    canOrganize: row?.canOrganize === true,
    isAdmin: row?.isAdmin === true,
  };
}

/**
 * `children` is the create control. It renders only when the viewer may create;
 * otherwise the explainer takes its place, so the slot is never empty.
 */
export function OrganizerCta({ children }: { children: React.ReactNode }) {
  const { canOrganize } = useOrganizerCapability();
  if (canOrganize) return <>{children}</>;
  return <CompeteGuide canOrganize={false} />;
}
