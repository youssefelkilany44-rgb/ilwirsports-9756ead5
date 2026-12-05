import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { authBoot } from "@/lib/auth-boot";
import { acceptAdminInvite } from "@/lib/admin.functions";
import { Button } from "@/components/ui/button";
import { Shield } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/admin/invite/$token")({
  head: () => ({
    meta: [{ title: "Admin invite · ILWIR" }, { name: "robots", content: "noindex,nofollow" }],
  }),
  component: AcceptInvitePage,
});

function AcceptInvitePage() {
  const { token } = Route.useParams();
  const navigate = useNavigate();
  const acceptFn = useServerFn(acceptAdminInvite);
  const [status, setStatus] = useState<
    "checking" | "need-auth" | "ready" | "accepting" | "done" | "error"
  >("checking");
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [email, setEmail] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    (async () => {
      await authBoot.ready();
      const user = authBoot.getState().user;
      if (!user) {
        setStatus("need-auth");
        return;
      }
      setEmail(user.email ?? null);
      setStatus("ready");
    })();
  }, []);

  async function accept() {
    setStatus("accepting");
    try {
      await acceptFn({ data: { token } });
      toast.success("You're now an admin");
      setStatus("done");
      setTimeout(() => navigate({ to: "/admin" as any }), 800);
    } catch (e: any) {
      // Map typed server-fn codes to human-friendly copy.
      const code: string | undefined = e?.code ?? e?.cause?.code;
      const friendly: Record<string, string> = {
        INVITE_NOT_FOUND: "This invite link is invalid or has been revoked.",
        INVITE_USED: "This invite has already been used. Ask an admin to issue a new one.",
        INVITE_EXPIRED: "This invite has expired. Ask an admin to reissue it.",
        INVITE_EMAIL_MISMATCH: e?.message ?? "This invite is for a different email.",
        INVITE_EMAIL_UNVERIFIED:
          e?.message ??
          "Verify your email address first (open the confirmation link we sent), then accept the invite again.",
      };
      setErrorCode(code ?? null);
      setError(friendly[code ?? ""] ?? e?.message ?? "Failed to accept invite");
      setStatus("error");
    }
  }

  return (
    <div className="min-h-dvh flex items-center justify-center bg-gradient-to-br from-background via-background to-background p-6">
      <div className="w-full max-w-md rounded-3xl border border-border bg-card p-8 shadow-[0_0_60px_-20px_rgba(16,185,129,0.4)] backdrop-blur">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/10 ring-1 ring-emerald-400/30">
            <Shield className="h-6 w-6 text-emerald-300" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold text-foreground">Admin invite</h1>
            <p className="text-xs text-muted-foreground">Restricted · staff only</p>
          </div>
        </div>

        <div className="mt-7 space-y-4">
          {status === "checking" && (
            <p className="text-sm text-muted-foreground">Checking your session…</p>
          )}

          {status === "need-auth" && (
            <>
              <p className="text-sm text-muted-foreground">
                Sign in with the email this invite was sent to, then return here to accept.
              </p>
              <Link to={"/admin/login" as any} search={{ return: `/admin/invite/${token}` } as any}>
                <Button className="w-full bg-emerald-500 text-black hover:bg-emerald-400 font-semibold">
                  Sign in to accept
                </Button>
              </Link>
            </>
          )}

          {status === "ready" && (
            <>
              <p className="text-sm text-muted-foreground">
                Signed in as <span className="text-foreground">{email}</span>. Accept this invite to
                grant your account admin access.
              </p>
              <Button
                onClick={accept}
                className="w-full bg-emerald-500 text-black hover:bg-emerald-400 font-semibold"
              >
                Accept invite
              </Button>
            </>
          )}

          {status === "accepting" && <p className="text-sm text-muted-foreground">Accepting…</p>}

          {status === "done" && (
            <p className="text-sm text-emerald-300">
              Admin access granted. Redirecting to the console…
            </p>
          )}

          {status === "error" && (
            <>
              {errorCode && (
                <p
                  className="text-[10px] uppercase tracking-[0.18em] text-rose-400/80"
                  data-testid="invite-error-code"
                >
                  {errorCode.replace(/_/g, " ")}
                </p>
              )}
              <p className="text-sm text-rose-300" data-testid="invite-error-message">
                {error}
              </p>
              {errorCode !== "INVITE_USED" &&
                errorCode !== "INVITE_EXPIRED" &&
                errorCode !== "INVITE_NOT_FOUND" && (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setError(null);
                      setErrorCode(null);
                      setStatus("ready");
                    }}
                    className="w-full border-border bg-card text-foreground hover:bg-emerald-500/10"
                  >
                    Try again
                  </Button>
                )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
