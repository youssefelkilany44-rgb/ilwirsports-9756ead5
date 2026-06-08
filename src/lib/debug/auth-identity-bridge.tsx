/**
 * Dev/E2E identity bridge.
 *
 * Exposes the two canonical user-id sources on `window.__ilwirAuthIdentity`
 * so Playwright can assert they agree across sign-in → invite → onboarding:
 *
 *   - `hookUserId`    — what React components see via `useUserId()`
 *   - `clientUserId`  — what non-React callers see via `getClientUserId()`
 *   - `authReady`     — whether `authBoot` has hydrated
 *
 * The user id is not a secret (the signed-in user already knows it), but to
 * avoid accidental coupling in product code we still mount this only when
 * `import.meta.env.DEV` is true OR the URL carries `?e2e=identity`. The
 * Playwright spec sets the query string.
 */
import { useEffect } from "react";
import { useUserId, useAuthReady } from "@/hooks/use-user-id";
import { getClientUserId } from "@/lib/require-auth-client";

declare global {
  interface Window {
    __ilwirAuthIdentity?: {
      hookUserId: string | null | undefined;
      clientUserId: string | null;
      authReady: boolean;
      updatedAt: number;
    };
  }
}

function enabled(): boolean {
  if (typeof window === "undefined") return false;
  if (import.meta.env.DEV) return true;
  try {
    return new URLSearchParams(window.location.search).get("e2e") === "identity";
  } catch {
    return false;
  }
}

export function AuthIdentityBridge() {
  const hookUserId = useUserId();
  const { isReady } = useAuthReady();

  useEffect(() => {
    if (!enabled()) return;
    window.__ilwirAuthIdentity = {
      hookUserId,
      clientUserId: getClientUserId(),
      authReady: isReady,
      updatedAt: Date.now(),
    };
  }, [hookUserId, isReady]);

  return null;
}
