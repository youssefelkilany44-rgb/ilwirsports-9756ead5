/**
 * VerificationCelebrationHost — mounted once in __root.tsx. Polls the
 * server on every signed-in app boot; if the user has just earned their
 * blue tick, opens <VerificationCelebration /> and seals it server-side
 * so it never replays. Failure is silent — we never block the app boot
 * on this.
 */
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  getMyVerificationCelebration,
  markVerificationCelebrated,
  type VerificationTrigger,
} from "@/lib/verification.functions";
import { VerificationCelebration } from "./VerificationCelebration";
import { supabase } from "@/integrations/supabase/client";

export function VerificationCelebrationHost() {
  const fetchState = useServerFn(getMyVerificationCelebration);
  const seal = useServerFn(markVerificationCelebrated);
  const [open, setOpen] = useState(false);
  const [trigger, setTrigger] = useState<VerificationTrigger>("manual");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user || cancelled) return;
        const res = await fetchState();
        if (cancelled || !res?.shouldCelebrate) return;
        setTrigger(res.trigger ?? "manual");
        setOpen(true);
        // Seal immediately so it strictly never replays, even if the
        // user reloads mid-animation.
        seal().catch(() => {});
      } catch {
        /* silent — never block boot */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [fetchState, seal]);

  return (
    <VerificationCelebration
      open={open}
      trigger={trigger}
      onDone={() => setOpen(false)}
    />
  );
}
