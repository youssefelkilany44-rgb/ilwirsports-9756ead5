import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Copy,
  ExternalLink,
  MessageSquare,
  Shield,
  CheckCircle2,
  RefreshCw,
  Wifi,
  WifiOff,
  Loader2,
  LogOut,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { currentSession, currentUserId } from "@/lib/current-user";
import { useAuth } from "@/lib/auth";
import {
  getMcpConnectionStatus,
  disconnectMcp,
  type McpConnectionStatus,
} from "@/lib/mcp-connect.functions";
import { ConnectGuideSteps } from "@/components/connect/ConnectGuideSteps";
import {
  buildConnectGuide,
  type ConnectGuide,
  type ConnectPlatform,
  type ConsentRead,
} from "@/lib/ask-ilwir/connect-guide";

const MCP_URL = "https://ilwirsports.app/mcp";

type Platform = "chatgpt" | "claude";
type TelemetryStep =
  | "copy_mcp"
  | "open_connector"
  | "approve"
  | "run_test"
  | "disconnect"
  | "status_check";

const TEST_PROMPTS = [
  "@ilwirsports what should I do next?",
  "@ilwirsports find me a futsal session near KL tonight",
  "@ilwirsports show my upcoming sessions",
  "@ilwirsports give me my match-day checklist",
];

const AFTER_CONNECT = [
  "Ask for your profile",
  "Ask for upcoming sessions",
  "Ask to find nearby sessions",
  "Ask for match-day checklist",
];

// Fire-and-forget telemetry. Uses analytics_events which allows anon+auth insert.
async function trackConnect(
  step: TelemetryStep,
  props: { platform?: Platform; ok?: boolean; error?: string; [k: string]: unknown } = {},
) {
  try {
    const uid = await currentUserId();
    await supabase.from("analytics_events").insert({
      name: `ask_ilwir_connect.${step}`,
      user_id: uid,
      path: typeof window !== "undefined" ? window.location.pathname : "/ask-ilwir/connect",
      props: props as never,
    });
  } catch (e) {
    console.debug("[ask-ilwir/connect] telemetry failed", e);
  }
}

function chatgptPrefillUrl(prompt: string) {
  return `https://chatgpt.com/?q=${encodeURIComponent(prompt)}`;
}
function claudePrefillUrl(prompt: string) {
  return `https://claude.ai/new?q=${encodeURIComponent(prompt)}`;
}

export const Route = createFileRoute("/ask-ilwir/connect")({
  head: () => ({
    meta: [
      { title: "Connect Ask ILWIR to ChatGPT or Claude — ILWIR Sports" },
      {
        name: "description",
        content:
          "Connect Ask ILWIR to ChatGPT or Claude via MCP. Baby-step setup, no passwords, no keys — approve securely inside your AI app.",
      },
      { property: "og:title", content: "Connect Ask ILWIR — ChatGPT & Claude" },
      {
        property: "og:description",
        content: "Premium quick-setup guide for connecting Ask ILWIR via MCP.",
      },
    ],
  }),
  component: ConnectPage,
});

export function ConnectPage() {
  const { user, actorRevision, loading, isConfirmedAuthenticated } = useAuth();
  const actorId = isConfirmedAuthenticated ? (user?.id ?? null) : null;
  // A new account/login generation must not inherit the previous account's
  // local status or accept its outstanding read completion.
  return (
    <ConnectPageForActor
      key={`${actorId ?? "signed-out"}:${actorRevision}`}
      actorId={actorId}
      identityLoading={loading}
    />
  );
}

function ConnectPageForActor({
  actorId,
  identityLoading,
}: {
  actorId: string | null;
  identityLoading: boolean;
}) {
  const readGeneration = useRef(0);
  const disconnectGeneration = useRef(0);
  useEffect(
    () => () => {
      disconnectGeneration.current += 1;
    },
    [],
  );
  const [refreshKey, setRefreshKey] = useState(0);
  const [status, setStatus] = useState<McpConnectionStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  // 026 T039: "we could not read it" is its own state, not "disconnected".
  const [statusError, setStatusError] = useState<string | null>(null);
  const [disconnecting, setDisconnecting] = useState(false);
  const [disconnectError, setDisconnectError] = useState<string | null>(null);
  const [disconnectAttempts, setDisconnectAttempts] = useState(0);
  const [authed, setAuthed] = useState<boolean | null>(null);

  const fetchStatus = useServerFn(getMcpConnectionStatus);
  const runDisconnect = useServerFn(disconnectMcp);

  const loadStatus = useCallback(async () => {
    const generation = ++readGeneration.current;
    const isCurrent = () => generation === readGeneration.current;
    setStatusLoading(true);
    try {
      if (identityLoading) return;
      const liveSession = await currentSession();
      if (!isCurrent()) return;
      if (!liveSession || liveSession.user.id !== actorId) {
        setAuthed(false);
        setStatus(null);
        return;
      }
      setAuthed(true);
      const s = await fetchStatus();
      if (!isCurrent()) return;
      setStatus(s);
      setStatusError(null);
      void trackConnect("status_check", { ok: true, connected: s.connected });
    } catch (e) {
      if (!isCurrent()) return;
      void trackConnect("status_check", { ok: false, error: (e as Error).message });
      setStatus(null);
      setStatusError((e as Error).message || "assistant_status_read_failed");
    } finally {
      if (isCurrent() && !identityLoading) setStatusLoading(false);
    }
  }, [fetchStatus, actorId, identityLoading]);

  useEffect(() => {
    void loadStatus();
    if (typeof window === "undefined") return;
    const onVisible = () => {
      if (document.visibilityState === "visible") void loadStatus();
    };
    const onFocus = () => void loadStatus();
    // Callback path: consent route (or any surface) can broadcast approval
    // so the pill updates immediately instead of waiting for the 30s poll.
    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel("ilwir:mcp");
      bc.onmessage = (ev) => {
        if (ev?.data?.type === "approved" || ev?.data?.type === "revoked") void loadStatus();
      };
    } catch {
      /* older browsers: skip */
    }
    const onMsg = (ev: MessageEvent) => {
      if (ev.origin !== window.location.origin) return;
      if ((ev?.data as { type?: string } | null)?.type === "ilwir:mcp:approved") void loadStatus();
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onFocus);
    window.addEventListener("message", onMsg);

    // Realtime: any new mcp_tool_call for this user proves the connector works.
    let channel: ReturnType<typeof supabase.channel> | null = null;
    void (async () => {
      const uid = await currentUserId();
      if (!uid) return;
      channel = supabase
        .channel(`mcp-connect-${uid}`)
        .on(
          "postgres_changes" as never,
          {
            event: "INSERT",
            schema: "public",
            table: "mcp_tool_calls",
            filter: `user_id=eq.${uid}`,
          } as never,
          () => void loadStatus(),
        )
        .subscribe();
    })();

    const t = window.setInterval(() => void loadStatus(), 30_000);
    return () => {
      readGeneration.current += 1;
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("message", onMsg);
      bc?.close();
      if (channel) void supabase.removeChannel(channel);
      window.clearInterval(t);
    };
  }, [loadStatus]);

  async function copyMcp() {
    try {
      await navigator.clipboard.writeText(MCP_URL);
      toast.success("MCP link copied", { description: MCP_URL });
      void trackConnect("copy_mcp", { ok: true });
    } catch (e) {
      toast.error("Copy failed", { description: "Long-press to copy manually" });
      void trackConnect("copy_mcp", { ok: false, error: (e as Error).message });
    }
  }

  async function copyPrompt(p: string) {
    try {
      await navigator.clipboard.writeText(p);
      toast.success("Prompt copied");
    } catch {
      toast.error("Copy failed");
    }
  }

  function openConnector(platform: Platform) {
    const url = platform === "chatgpt" ? "https://chat.openai.com" : "https://claude.ai";
    window.open(url, "_blank", "noopener,noreferrer");
    void trackConnect("open_connector", { platform, ok: true });
  }

  function openWithPrompt(platform: Platform, prompt: string) {
    const url = platform === "chatgpt" ? chatgptPrefillUrl(prompt) : claudePrefillUrl(prompt);
    window.open(url, "_blank", "noopener,noreferrer");
    void trackConnect("run_test", { platform, prompt, ok: true });
  }

  async function handleDisconnect() {
    if (!actorId || disconnecting) return;
    if (
      !confirm(
        "Revoke all current ILWIR app authorizations, including ChatGPT and Claude? Existing access tokens may work until they expire. You can authorize an app again later.",
      )
    )
      return;
    const generation = ++disconnectGeneration.current;
    const isCurrent = () => generation === disconnectGeneration.current;
    setDisconnecting(true);
    setDisconnectError(null);
    setDisconnectAttempts((n) => n + 1);
    try {
      const res = await runDisconnect({ data: { expectedUserId: actorId } });
      if (!isCurrent()) return;
      const acknowledged = `${res.revoked} revocation${res.revoked === 1 ? "" : "s"} acknowledged by ILWIR's authorization provider.`;
      const expiry = "Existing access tokens may still work until they expire.";
      if (res.outcome === "revoked") {
        toast.success("Authorizations revoked", {
          description: `${acknowledged} ${expiry} Remove the connector in ChatGPT/Claude settings too.`,
        });
      } else if (res.outcome === "no_active_grants") {
        toast.message("No active authorizations found", {
          description: `No revocation was performed. ${expiry} Remove any remaining connector in ChatGPT/Claude settings.`,
        });
      } else {
        const message =
          res.outcome === "not_applied"
            ? "Unable to verify the account or its authorizations. No revocation request was sent."
            : res.outcome === "incomplete"
              ? `${acknowledged} ${res.remaining} active authorization${res.remaining === 1 ? " remains" : "s remain"}. ${expiry}`
              : `${acknowledged} The complete disconnect could not be verified. ${expiry} Check status before trying again.`;
        setDisconnectError(message);
        toast.error("Disconnect not confirmed", { description: message });
      }
      void trackConnect("disconnect", {
        ok: res.outcome === "revoked" || res.outcome === "no_active_grants",
        outcome: res.outcome,
        revoked: res.revoked,
        remaining: res.remaining,
      });
      if (res.revoked > 0) {
        try {
          const channel = new BroadcastChannel("ilwir:mcp");
          channel.postMessage({ type: "revoked" });
          channel.close();
        } catch {
          /* Broadcast is a refresh hint, not a revocation receipt. */
        }
      }
      // Only the current actor's status reader may update the connection pill.
      await loadStatus();
    } catch {
      if (!isCurrent()) return;
      const message =
        "The disconnect result could not be verified. Some authorizations may have been revoked. Check status before trying again.";
      setDisconnectError(message);
      toast.error("Disconnect not confirmed", { description: message });
      void trackConnect("disconnect", {
        ok: false,
        outcome: "unverified",
        attempt: disconnectAttempts + 1,
      });
      await loadStatus();
    } finally {
      if (isCurrent()) setDisconnecting(false);
    }
  }

  const connected = status?.connected ?? false;
  // 026 T039: the same model /connect renders. A failed read is `failed`, and
  // the guide shows the manual fallback instead of implying "connected".
  const consentRead: ConsentRead = statusLoading
    ? { status: "idle" }
    : statusError
      ? { status: "failed", reason: statusError }
      : authed === false
        ? { status: "idle" }
        : { status: "ok", connected };

  return (
    <main className="min-h-screen bg-gradient-to-b from-background via-background to-background text-foreground pb-24">
      <div className="max-w-3xl mx-auto px-4 pt-10 sm:pt-14">
        {/* Header */}
        <div className="text-center mb-6">
          <Badge className="bg-emerald-500/10 text-emerald-300 border border-emerald-500/30 mb-4">
            <DiamondIcon className="w-3 h-3 mr-1" /> Ask ILWIR Connect
          </Badge>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight bg-gradient-to-r from-amber-200 via-amber-400 to-emerald-300 bg-clip-text text-transparent">
            Connect to ChatGPT or Claude
          </h1>
          <p className="mt-3 text-sm sm:text-base text-emerald-100/70 max-w-xl mx-auto">
            Bring your ILWIR sports life into your favourite AI. Baby-step setup — no passwords, no
            keys.
          </p>
        </div>

        {/* Live status */}
        <Card className="mb-6 bg-black/40 border-emerald-500/20">
          <CardContent className="pt-5 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
            <div className="flex items-center gap-3">
              {statusLoading ? (
                <Loader2 className="w-5 h-5 animate-spin text-emerald-300" />
              ) : connected ? (
                <Wifi className="w-5 h-5 text-emerald-400" />
              ) : (
                <WifiOff className="w-5 h-5 text-amber-400" />
              )}
              <div>
                <div className="text-sm font-semibold text-emerald-100">
                  {statusLoading
                    ? "Checking connection…"
                    : authed === false
                      ? "Sign in to check status"
                      : statusError
                        ? "Connection status unavailable"
                        : connected
                          ? "Connected"
                          : "Not connected"}
                </div>
                <div className="text-xs text-emerald-100/60">
                  {connected && status
                    ? `${status.consents} active authorization${status.consents > 1 ? "s" : ""}${
                        status.lastToolCallAt
                          ? ` · last activity ${new Date(status.lastToolCallAt).toLocaleString()}`
                          : ""
                      }`
                    : "We check every 30s and when you return to this tab."}
                </div>
              </div>
            </div>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="ghost"
                onClick={loadStatus}
                disabled={statusLoading}
                className="text-emerald-200/80"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 mr-1.5 ${statusLoading ? "animate-spin" : ""}`}
                />{" "}
                Refresh
              </Button>
              {connected && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void handleDisconnect()}
                  disabled={disconnecting}
                  className="border-red-500/40 text-red-200 hover:bg-red-500/10"
                >
                  {disconnecting ? (
                    <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                  ) : (
                    <LogOut className="w-3.5 h-3.5 mr-1.5" />
                  )}
                  Disconnect
                </Button>
              )}
            </div>
          </CardContent>
          {disconnectError && (
            <div
              role="alert"
              data-testid="disconnect-error"
              className="mx-5 mb-5 rounded-md border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-100"
            >
              <div className="font-semibold text-red-200">Disconnect not confirmed</div>
              <div className="mt-1 text-red-100/90 break-words">{disconnectError}</div>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void handleDisconnect()}
                  disabled={disconnecting}
                  className="border-red-500/40 text-red-100 hover:bg-red-500/20 h-7 text-[11px]"
                >
                  {disconnecting ? (
                    <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3 h-3 mr-1" />
                  )}
                  Retry
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setDisconnectError(null)}
                  className="text-red-100/80 hover:text-red-100 h-7 text-[11px]"
                >
                  Dismiss
                </Button>
              </div>
              <div className="mt-2 text-[11px] text-red-100/70">
                Still stuck? Open ChatGPT / Claude → Connectors and remove ILWIR from there — that
                revokes access on the AI side.
              </div>
            </div>
          )}
        </Card>

        {/* Auth CTA — the whole flow needs a signed-in user so ChatGPT/Claude
            can OAuth-approve as them. Surface this loudly when signed out. */}
        {authed === false && (
          <Card className="mb-6 border-amber-500/40 bg-amber-500/5" data-testid="connect-auth-cta">
            <CardContent className="pt-5 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
              <div className="flex items-start gap-3">
                <Shield className="w-5 h-5 text-amber-300 mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-amber-100">Sign in to connect</div>
                  <div className="text-xs text-amber-100/70">
                    ChatGPT & Claude connect as your ILWIR account. Sign in first, then come back to
                    finish.
                  </div>
                </div>
              </div>
              <Button
                size="sm"
                onClick={() => {
                  const here =
                    typeof window !== "undefined" ? window.location.pathname : "/ask-ilwir/connect";
                  window.location.href = `/auth?next=${encodeURIComponent(here)}`;
                }}
                className="bg-amber-500 text-black hover:bg-amber-400 shrink-0"
              >
                Sign in
              </Button>
            </CardContent>
          </Card>
        )}

        {/* MCP URL card */}
        <Card className="mb-6 bg-black/40 border-emerald-500/20 backdrop-blur-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-emerald-100">
              <Shield className="w-4 h-4 text-amber-400" /> Your MCP link
            </CardTitle>
            <CardDescription className="text-emerald-100/60">
              Paste this into ChatGPT or Claude's connector setup.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col sm:flex-row gap-2">
              <code className="flex-1 px-3 py-2 rounded-md bg-emerald-950/50 border border-emerald-500/20 text-emerald-200 font-mono text-sm break-all">
                {MCP_URL}
              </code>
              <Button
                onClick={copyMcp}
                className="bg-gradient-to-r from-amber-500 to-amber-600 text-black hover:from-amber-400 hover:to-amber-500 font-semibold"
              >
                <Copy className="w-4 h-4 mr-2" /> Copy MCP link
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Quick actions */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-8">
          <Button
            variant="outline"
            className="bg-black/40 border-emerald-500/30 hover:bg-emerald-500/10 text-emerald-100 h-12"
            onClick={() => openConnector("chatgpt")}
          >
            <ExternalLink className="w-4 h-4 mr-2" /> Open ChatGPT
          </Button>
          <Button
            variant="outline"
            className="bg-black/40 border-emerald-500/30 hover:bg-emerald-500/10 text-emerald-100 h-12"
            onClick={() => openConnector("claude")}
          >
            <ExternalLink className="w-4 h-4 mr-2" /> Open Claude
          </Button>
        </div>

        {/* Setup tabs */}
        <Tabs defaultValue="chatgpt" className="mb-8" key={refreshKey}>
          <TabsList className="grid grid-cols-2 bg-black/40 border border-emerald-500/20">
            <TabsTrigger
              value="chatgpt"
              className="data-[state=active]:bg-emerald-500/20 data-[state=active]:text-amber-300"
            >
              ChatGPT
            </TabsTrigger>
            <TabsTrigger
              value="claude"
              className="data-[state=active]:bg-emerald-500/20 data-[state=active]:text-amber-300"
            >
              Claude
            </TabsTrigger>
          </TabsList>

          <TabsContent value="chatgpt">
            <GuideCard
              title="Connect with ChatGPT"
              guide={buildConnectGuide("chatgpt", consentRead)}
            />
          </TabsContent>
          <TabsContent value="claude">
            <GuideCard
              title="Connect with Claude"
              guide={buildConnectGuide("claude", consentRead)}
            />
          </TabsContent>
        </Tabs>

        <div className="flex justify-end mb-8">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setRefreshKey((k) => k + 1);
              toast.success("Guide refreshed");
            }}
            className="text-emerald-200/70 hover:text-amber-300"
          >
            <RefreshCw className="w-3 h-3 mr-2" /> Refresh connection guide
          </Button>
        </div>

        {/* Test prompts */}
        <Card className="mb-6 bg-black/40 border-emerald-500/20">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-emerald-100">
              <MessageSquare className="w-4 h-4 text-amber-400" /> Send a test prompt
            </CardTitle>
            <CardDescription className="text-emerald-100/60">
              Copy, or open ChatGPT / Claude with the prompt already filled in.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {TEST_PROMPTS.map((p) => (
              <div
                key={p}
                className="flex flex-col sm:flex-row gap-2 p-2 rounded-md bg-emerald-950/40 border border-emerald-500/20"
              >
                <span className="flex-1 font-mono text-xs sm:text-sm text-emerald-100 self-center break-words">
                  {p}
                </span>
                <div className="flex gap-1.5 flex-wrap">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => copyPrompt(p)}
                    className="text-emerald-200/80"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => openWithPrompt("chatgpt", p)}
                    className="border-emerald-500/30 text-emerald-100 text-xs"
                  >
                    ChatGPT
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => openWithPrompt("claude", p)}
                    className="border-emerald-500/30 text-emerald-100 text-xs"
                  >
                    Claude
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* After connect */}
        <Card className="mb-6 bg-black/40 border-emerald-500/20">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-emerald-100">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" /> Connected? Try this first
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="space-y-2">
              {AFTER_CONNECT.map((item, i) => (
                <li key={item} className="flex gap-3 text-sm text-emerald-100/90">
                  <span className="w-6 h-6 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-amber-300 flex items-center justify-center text-xs font-semibold shrink-0">
                    {i + 1}
                  </span>
                  {item}
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>

        {/* Fallback */}
        {!connected && !statusLoading && (
          <Card className="mb-6 bg-gradient-to-br from-emerald-950/60 to-black/40 border-amber-500/20">
            <CardContent className="pt-6">
              <p className="text-sm text-emerald-100/80">
                <span className="font-semibold text-amber-300">Not connected?</span> You can still
                use Ask ILWIR inside the app. ChatGPT / Claude connection is completely optional.
              </p>
            </CardContent>
          </Card>
        )}

        {/* Safety copy */}
        <div className="rounded-lg border border-emerald-500/20 bg-black/30 p-4 space-y-2 text-xs text-emerald-100/70">
          <div className="flex gap-2">
            <Shield className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
            <p>Availability depends on your ChatGPT / Claude plan and connector settings.</p>
          </div>
          <div className="flex gap-2">
            <Shield className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
            <p>ILWIR never asks for your ChatGPT or Claude password.</p>
          </div>
          <div className="flex gap-2">
            <Shield className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
            <p>You can disconnect anytime from ChatGPT / Claude settings.</p>
          </div>
          <div className="flex gap-2">
            <Shield className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
            <p>Ask ILWIR can read your ILWIR data only after you approve.</p>
          </div>
        </div>
      </div>
    </main>
  );
}

function GuideCard({ title, guide }: { title: string; guide: ConnectGuide }) {
  return (
    <Card className="mt-3 bg-black/40 border-emerald-500/20">
      <CardHeader>
        <CardTitle className="text-emerald-100">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <ConnectGuideSteps
          guide={guide}
          onStepAction={(platform: ConnectPlatform, stepId: string) =>
            void trackConnect("approve", { platform, ok: true, marked_by_user: true, stepId })
          }
        />
      </CardContent>
    </Card>
  );
}
