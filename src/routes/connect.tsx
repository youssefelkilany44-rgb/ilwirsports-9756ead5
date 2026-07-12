import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Copy, Check, ExternalLink, Bot } from "lucide-react";
import { MCP_SERVER_URL } from "@/lib/mcp-url";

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

function ConnectPage() {
  const mcpUrl = MCP_SERVER_URL;
  const [copied, setCopied] = useState(false);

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
      <div className="mx-auto max-w-2xl px-5 pt-10 pb-24">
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
                href="https://chatgpt.com/#settings/Connectors/Advanced"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-emerald-300 underline"
              >
                ChatGPT connector settings <ExternalLink className="h-3 w-3" />
              </a>{" "}
              and enable Developer mode (read the risk notice shown there).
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
                href="https://claude.ai/customize/connectors?modal=add-custom-connector"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-emerald-300 underline"
              >
                Claude's Add custom connector <ExternalLink className="h-3 w-3" />
              </a>
              .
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
