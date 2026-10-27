import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Copy, Check, ExternalLink, Bot, PlugZap, Unplug, HelpCircle } from "lucide-react";
import { MCP_SERVER_URL } from "@/lib/mcp-url";
import { getMyAssistantStatus } from "@/lib/mcp-connection.functions";
import { BackButton } from "@/components/navigation/BackButton";
import { useUserId } from "@/hooks/use-user-id";
import { describeAssistantStatus } from "@/lib/assistant-status";
import type { AssistantTone } from "@/lib/assistant-status";
import { AssistantReconnectSteps } from "@/components/settings/AssistantReconnectSteps";
import type { AssistantStatus } from "@/lib/mcp-connection.functions";

export const Route = createFileRoute("/connect")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Connect an AI assistant · ILWIR" },
      {
        name: "description",
        content:
          "Connect ChatGPT or Claude to ILWIR so your AI assistant can help you find sessions, host, and act on your behalf.",
      },
    ],
  }),
  component: ConnectPage,
});

const TONE_STYLES: Record<AssistantTone, { box: string; title: string; body: string }> = {
  loading: { box: "border-border bg-card/40", title: "text-pearl", body: "text-mist" },
  unknown: { box: "border-border bg-card/60", title: "text-pearl", body: "text-mist" },
  never: {
    box: "border-amber-400/25 bg-amber-400/[0.07]",
    title: "text-amber-100",
    body: "text-amber-200/75",
  },
  expired: {
    box: "border-amber-400/30 bg-amber-400/[0.09]",
    title: "text-amber-100",
    body: "text-amber-200/80",
  },
  connected: {
    box: "border-emerald-400/30 bg-emerald-400/[0.08]",
    title: "text-emerald-100",
    body: "text-emerald-200/80",
  },
};

const TONE_ICON: Record<AssistantTone, typeof PlugZap> = {
  loading: HelpCircle,
  unknown: HelpCircle,
  never: Unplug,
  expired: Unplug,
  connected: PlugZap,
};

function ConnectionStatus({
  status,
  loading,
}: {
  status?: AssistantStatus;
  loading: boolean;
}) {
  const d = describeAssistantStatus(status, loading);
  if (d.tone === "loading") {
    return (
      <div className="mb-6 h-[62px] animate-pulse rounded-2xl border border-border bg-card/40" />
    );
  }
  const tone = TONE_STYLES[d.tone];
  const Icon = TONE_ICON[d.tone];
  return (
    <div className={`mb-6 flex items-start gap-3 rounded-2xl border p-4 ${tone.box}`}>
      <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${tone.title}`} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className={`text-sm font-semibold ${tone.title}`}>{d.label}</p>
        {d.detail ? <p className={`mt-0.5 text-xs ${tone.body}`}>{d.detail}</p> : null}
        {d.tone === "expired" ? <AssistantReconnectSteps /> : null}
      </div>
    </div>
  );
}

function ConnectPage() {
  const mcpUrl = MCP_SERVER_URL;
  const [copied, setCopied] = useState(false);
  // /connect is public — it is linked from the site footer. Only ask for
  // connection status once a session has actually hydrated, or the server
  // function 401s for every signed-out visitor.
  const userId = useUserId();
  const { data: status, isLoading: statusLoading } = useQuery({
    queryKey: ["mcp", "assistant-status", userId],
    queryFn: () => getMyAssistantStatus(),
    enabled: !!userId,
    retry: false,
    staleTime: 60_000,
  });

  async function copy() {
    if (!mcpUrl) return;
    try {
      await navigator.clipboard.writeText(mcpUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* ignore */
    }
  }

  return (
    <main className="min-h-dvh bg-background text-foreground">
      {/* This page is reached from Settings and from the Ask panel, and had no
          way back out of it. */}
      <div className="sticky top-0 z-30 flex items-center gap-2 border-b border-white/8 bg-background/90 px-4 py-3 backdrop-blur-md">
        <BackButton fallbackTo="/settings/account/connections" />
        <h1 className="truncate font-display text-sm font-bold text-pearl">Connect an assistant</h1>
      </div>
      <div className="mx-auto max-w-2xl px-5 pt-8 pb-24">
        {userId ? <ConnectionStatus status={status} loading={statusLoading} /> : null}
        <div className="mb-8">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/5 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.3em] text-emerald-300">
            <Bot className="h-3 w-3" /> Agent integrations
          </div>
          <h1 className="mt-4 font-display text-3xl font-bold text-pearl">
            Connect an AI assistant to ILWIR
          </h1>
          <p className="mt-2 text-sm text-mist">
            Add ILWIR as a custom connector in ChatGPT or Claude. Your assistant will sign in as you
            and can help you find sessions, host, and more.
          </p>
        </div>

        <section className="rounded-2xl border border-border bg-card/60 p-5">
          <p className="text-[10px] font-semibold uppercase tracking-[0.25em] text-mist">
            ILWIR server URL
          </p>
          <div className="mt-2 flex items-center gap-2">
            <code className="flex-1 truncate rounded-lg bg-background/70 px-3 py-2 font-mono text-sm text-pearl">
              {mcpUrl || "Loading…"}
            </code>
            <button
              type="button"
              onClick={copy}
              disabled={!mcpUrl}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-3 py-2 text-xs font-semibold text-emerald-100 disabled:opacity-50"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <p className="mt-2 text-[11px] text-mist">
            You'll paste this URL into ChatGPT or Claude's connector setup.
          </p>
        </section>

        <section className="mt-6 rounded-2xl border border-border bg-card/60 p-5">
          <h2 className="font-display text-lg font-semibold text-pearl">ChatGPT</h2>
          <ol className="mt-3 space-y-2 text-sm text-mist list-decimal list-inside">
            <li>
              Open{" "}
              <a
                href="https://chatgpt.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-emerald-300 underline"
              >
                ChatGPT <ExternalLink className="h-3 w-3" />
              </a>{" "}
              and go to <span className="text-pearl">Settings &rarr; Connectors &rarr; Advanced</span>, then enable Developer mode (read the risk notice shown there).
            </li>
            <li>In the chat composer's "+" menu, turn on Developer mode.</li>
            <li>
              Click <span className="text-pearl">Add sources</span>, then{" "}
              <span className="text-pearl">Connect more</span>.
            </li>
            <li>
              Name the connector <span className="text-pearl">ILWIR</span> and paste the URL above.
            </li>
            <li>Sign in to ILWIR when prompted, then ask ChatGPT to use ILWIR.</li>
          </ol>
        </section>

        <section className="mt-4 rounded-2xl border border-border bg-card/60 p-5">
          <h2 className="font-display text-lg font-semibold text-pearl">Claude</h2>
          <ol className="mt-3 space-y-2 text-sm text-mist list-decimal list-inside">
            <li>
              Open{" "}
              <a
                href="https://claude.ai/"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-emerald-300 underline"
              >
                Claude <ExternalLink className="h-3 w-3" />
              </a>{" "}
              and go to <span className="text-pearl">Settings &rarr; Connectors</span>, then{" "}
              <span className="text-pearl">Add custom connector</span>.
            </li>
            <li>
              Name the connector <span className="text-pearl">ILWIR</span> and paste the URL above.
            </li>
            <li>Sign in to ILWIR when prompted.</li>
            <li>
              Enable the ILWIR connector from the chat composer, then ask Claude to use ILWIR.
            </li>
          </ol>
        </section>

        <p className="mt-6 text-center text-[11px] text-mist">
          Your assistant acts as your signed-in ILWIR account. You can revoke access anytime from{" "}
          <a href="/settings/account/connections" className="text-emerald-300 underline">
            Settings → Connections
          </a>
          .
        </p>
      </div>
    </main>
  );
}
