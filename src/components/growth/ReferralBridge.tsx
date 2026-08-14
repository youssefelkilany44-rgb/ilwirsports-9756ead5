/**
 * ReferralBridge — captures a referral link for guests and redeems it once the
 * user is authenticated. Mounted once in __root beside the other bridges so it
 * never touches the auth/OAuth flow itself.
 *
 *  - Guest lands on any URL carrying `?ref=<referrer_uuid>` → store it.
 *  - The moment a user is authenticated, if a stored ref exists (and isn't the
 *    user's own id), call redeemReferral once. The server fn is idempotent
 *    (UNIQUE(referee_id) + ignoreDuplicates), so a replay is a harmless no-op —
 *    the referee gets the 7-day trial and the referrer gets the milestone.
 */
import { useEffect, useRef } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useAuth } from "@/lib/auth";
import { redeemReferral } from "@/lib/referral.functions";

const REF_KEY = "ilwir_ref";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function readRef(): string | null {
  try {
    return window.localStorage.getItem(REF_KEY);
  } catch {
    return null;
  }
}
function clearRef(): void {
  try {
    window.localStorage.removeItem(REF_KEY);
  } catch {
    /* ignore */
  }
}

export function ReferralBridge() {
  const { user } = useAuth();
  const redeem = useServerFn(redeemReferral);
  const attempted = useRef(false);

  // Capture ?ref while still a guest.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const ref = new URLSearchParams(window.location.search).get("ref");
    if (ref && UUID_RE.test(ref)) {
      try {
        window.localStorage.setItem(REF_KEY, ref);
      } catch {
        /* ignore */
      }
    }
  }, []);

  // Redeem once authenticated.
  useEffect(() => {
    if (!user?.id || attempted.current) return;
    const ref = readRef();
    if (!ref || !UUID_RE.test(ref) || ref === user.id) {
      clearRef();
      return;
    }
    attempted.current = true;
    void redeem({ data: { referrerId: ref } })
      .catch(() => {
        /* idempotent + fire-and-forget; failures never block the app */
      })
      .finally(clearRef);
  }, [user?.id, redeem]);

  return null;
}

export default ReferralBridge;
