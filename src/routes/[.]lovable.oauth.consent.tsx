import { createFileRoute, redirect } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { currentSession } from "@/lib/current-user";
import { classifyOAuthCallback, followOAuthRedirect } from "@/lib/oauth-consent-redirect";

type AuthOAuthNamespace = {
  getAuthorizationDetails: (id: string) => Promise<{
    data: {
      authorization_id?: string;
      client?: { id?: string; name?: string; client_name?: string; redirect_uris?: string[] } | null;
      redirect_url?: string;
      redirect_to?: string;
      scope?: string;
    } | null;
    error: { message: string } | null;
  }>;
  approveAuthorization: (id: string, options: { skipBrowserRedirect: boolean }) => Promise<{
    data: { redirect_url?: string; redirect_to?: string } | null;
    error: { message: string } | null;
  }>;
  denyAuthorization: (id: string, options: { skipBrowserRedirect: boolean }) => Promise<{
    data: { redirect_url?: string; redirect_to?: string } | null;
    error: { message: string } | null;
  }>;
};

function oauthNs() {
  return (supabase.auth as unknown as { oauth: AuthOAuthNamespace }).oauth;
}

export const Route = createFileRoute("/.lovable/oauth/consent")({
  ssr: false,
  validateSearch: (s: Record<string, unknown>) => ({
    authorization_id: typeof s.authorization_id === "string" ? s.authorization_id : "",
  }),
  beforeLoad: async ({ search, location }) => {
    // 022 UX T083 (PD D9-F2b): a missing authorization_id is a dead link, not an
    // exception. Throwing here rendered the same "Connection request failed"
    // panel but also logged a console error on every such visit — noise in the
    // client error log with no user benefit. The loader reports it as state.
    if (!search.authorization_id) return;
    const session = await currentSession();
    if (!session) {
      const next = location.pathname + location.searchStr;
      throw redirect({ to: "/login", search: { redirect: next } });
    }
  },
  loaderDeps: ({ search }) => ({ authorizationId: search.authorization_id }),
  loader: async ({ deps: { authorizationId } }) => {
    if (!authorizationId) return { __missing: "Missing authorization_id" as const };
    const { data, error } = await oauthNs().getAuthorizationDetails(authorizationId);
    if (error) throw new Error(error.message);
    const immediate = data?.redirect_url ?? data?.redirect_to;
    if (immediate && !data?.authorization_id) {
      // Already consented: return to the MCP client. Its callback may use a custom
      // scheme (workbuddy-ai://…), which TanStack's redirect() blocks, so the browser
      // follows it directly (see src/lib/oauth-consent-redirect.ts).
      const outcome = classifyOAuthCallback(immediate);
      if (outcome === "invalid" || !followOAuthRedirect(immediate)) {
        throw new Error("This app sent an invalid return address. Please start the connection again.");
      }
      return { ...data, redirecting: outcome };
    }
    if (!data?.client?.id || data.authorization_id !== authorizationId) {
      throw new Error("This connection request is no longer valid. Open a new connection request from the app.");
    }
    return data;
  },
  component: Consent,
  errorComponent: ({ error }) => (
    <ConsentFailure message={String((error as Error)?.message ?? error)} />
  ),
});

/** The one failure panel: a dead link and a thrown loader error look the same. */
function ConsentFailure({ message }: { message: string }) {
  return (
    <main className="min-h-screen flex items-center justify-center p-6">
      <div className="max-w-md w-full rounded-2xl border border-border bg-card p-6 text-card-foreground">
        <h1 className="text-lg font-semibold mb-2">Connection request failed</h1>
        <p className="text-sm text-muted-foreground">{message}</p>
      </div>
    </main>
  );
}

function Consent() {
  const details = Route.useLoaderData();
  const { authorization_id } = Route.useSearch();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [returning, setReturning] = useState<"approved" | "denied" | null>(null);

  if (details && "__missing" in details) {
    return <ConsentFailure message={details.__missing ?? "Missing authorization_id"} />;
  }

  const clientName = details?.client?.name ?? details?.client?.client_name ?? "an app";

  async function decide(approve: boolean) {
    setBusy(true);
    setError(null);
    try {
      const ns = oauthNs();
      const { data, error } = approve
        ? await ns.approveAuthorization(authorization_id, { skipBrowserRedirect: true })
        : await ns.denyAuthorization(authorization_id, { skipBrowserRedirect: true });
      if (error) throw new Error("The authorization server could not complete this request.");
      const target = data?.redirect_url ?? data?.redirect_to;
      const outcome = classifyOAuthCallback(target);
      if (outcome === "invalid" || !followOAuthRedirect(target)) {
        throw new Error("The authorization server returned an invalid callback.");
      }
      setReturning(outcome);
    } catch {
      setBusy(false);
      setError("The connection request could not be completed. Return to the requesting app and check its connection status before retrying.");
    }
  }

  if (details && "redirecting" in details && details.redirecting) {
    return <ReturningToApp clientName={clientName} outcome={details.redirecting} />;
  }
  if (returning) return <ReturningToApp clientName={clientName} outcome={returning} />;

  return (
    <main className="min-h-screen flex items-center justify-center p-6 bg-background text-foreground">
      <div className="max-w-md w-full rounded-2xl border border-border bg-card p-6 shadow-lg">
        <h1 className="text-xl font-semibold mb-1">Connect {clientName} to ILWIR</h1>
        <p className="text-sm text-muted-foreground mb-4">
          {clientName} will be able to call ILWIR&apos;s enabled tools under this authorization until access is revoked or otherwise expires. This
          does not bypass ILWIR&apos;s permissions or backend policies.
        </p>
        <ul className="text-sm text-muted-foreground space-y-1 mb-6 list-disc list-inside">
          <li>Requested scopes: {details?.scope || "Not specified by the authorization server"}</li>
          <li>Access ILWIR tools as your signed-in account</li>
        </ul>
        {error && (
          <p role="alert" className="text-sm text-destructive mb-3">
            {error}
          </p>
        )}
        <div className="flex gap-2">
          <button
            disabled={busy}
            onClick={() => decide(true)}
            className="flex-1 rounded-md bg-primary text-primary-foreground py-2 text-sm font-medium disabled:opacity-60"
          >
            {busy ? "Working…" : "Approve"}
          </button>
          <button
            disabled={busy}
            onClick={() => decide(false)}
            className="flex-1 rounded-md border border-border py-2 text-sm font-medium disabled:opacity-60"
          >
            Cancel connection
          </button>
        </div>
      </div>
    </main>
  );
}

/** Shown while the browser hands the authorization back to the MCP client. */
function ReturningToApp({ clientName, outcome }: { clientName: string; outcome: "approved" | "denied" }) {
  return (
    <main className="min-h-screen flex items-center justify-center p-6 bg-background text-foreground">
      <div
        role="status"
        aria-live="polite"
        className="max-w-md w-full rounded-2xl border border-border bg-card p-6 shadow-lg"
      >
        <h1 className="text-xl font-semibold mb-1">Returning to {clientName}…</h1>
        <p className="text-sm text-muted-foreground">
          {outcome === "denied"
            ? "Authorization was not granted. Return to the requesting app."
            : "Consent has been granted. Return to the requesting app to finish authorization and verify the connection."}
        </p>
      </div>
    </main>
  );
}
