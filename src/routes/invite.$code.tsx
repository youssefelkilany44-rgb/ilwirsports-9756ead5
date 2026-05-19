/**
 * /invite/<CODE> — short signed invite reader.
 *
 * This slice ships the reader UI; the cryptographically-signed token +
 * deferred deep-link redemption lives in the next slice. For now we map
 * the code through the existing session-invite redemption pipeline.
 */
import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, ShieldCheck } from "lucide-react";
import { APP_BRAND, shareUrl } from "@/lib/routes";
import { redeemSessionInvite } from "@/lib/sessions.functions";
import { track } from "@/lib/analytics";

export const Route = createFileRoute("/invite/$code")({
  head: ({ params }) => ({
    meta: [
      { title: `Invite ${params.code.toUpperCase()} — ${APP_BRAND}` },
      { name: "description", content: "A premium ILWIR invite is waiting." },
      { property: "og:title", content: `${APP_BRAND} invite — ${params.code.toUpperCase()}` },
      { property: "og:description", content: "Tap to accept. No Ego. Just ILWIR." },
      { property: "og:url", content: shareUrl.invite(params.code) },
    ],
    links: [{ rel: "canonical", href: shareUrl.invite(params.code) }],
  }),
  component: InviteReader,
});

function InviteReader() {
  const { code } = Route.useParams();
  const redeem = useServerFn(redeemSessionInvite);
  const [state, setState] = useState<
    | { phase: "loading" }
    | { phase: "ok"; sessionId: string }
    | { phase: "error"; message: string }
  >({ phase: "loading" });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      track("invite.opened", { code });
      try {
        const res = await redeem({ data: { token: code } });
        if (cancelled) return;
        if (res && typeof res === "object" && "sessionId" in res && res.sessionId) {
          setState({ phase: "ok", sessionId: String(res.sessionId) });
        } else {
          setState({ phase: "error", message: "This invite isn't valid anymore." });
        }
      } catch (e) {
        if (cancelled) return;
        setState({
          phase: "error",
          message: e instanceof Error ? e.message : "Invite couldn't be opened.",
        });
      }
    })();
    return () => { cancelled = true; };
  }, [code, redeem]);

  if (state.phase === "ok") {
    return <Navigate to="/sessions/$sessionId" params={{ sessionId: state.sessionId }} />;
  }

  return (
    <div className="grid min-h-dvh place-items-center bg-background px-6 text-center">
      <div className="max-w-sm">
        <p className="text-[10px] font-bold uppercase tracking-[0.35em] text-emerald-glow">{APP_BRAND}</p>
        <h1 className="mt-3 font-display text-3xl font-bold text-pearl">
          {state.phase === "loading" ? "Opening your invite" : "Invite unavailable"}
        </h1>
        <div className="mx-auto mt-6 grid h-14 w-14 place-items-center rounded-full bg-emerald-core/15">
          {state.phase === "loading" ? (
            <Loader2 className="h-6 w-6 animate-spin text-emerald-glow" />
          ) : (
            <ShieldCheck className="h-6 w-6 text-rose-300" />
          )}
        </div>
        {state.phase === "error" && (
          <p className="mt-4 text-sm text-mist">{state.message}</p>
        )}
        <p className="mt-6 text-[10px] uppercase tracking-[0.25em] text-mist">
          Code · {code.toUpperCase()}
        </p>
      </div>
    </div>
  );
}
