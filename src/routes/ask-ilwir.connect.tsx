import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { Copy, ExternalLink, MessageSquare, Shield, Sparkles, CheckCircle2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const MCP_URL = "https://ilwirsports.app/mcp";

const TEST_PROMPTS = [
  "@ilwirsports what should I do next?",
  "@ilwirsports find me a futsal session near KL tonight",
  "@ilwirsports show my upcoming sessions",
  "@ilwirsports give me my match-day checklist",
];

const CHATGPT_STEPS = [
  "Tap Copy MCP link below",
  "Open ChatGPT → Apps / Developer mode",
  "Create app or add a custom connector",
  `Paste ${MCP_URL}`,
  "Approve ILWIR login when prompted",
  'Ask: "@ilwirsports find me a session near me"',
];

const CLAUDE_STEPS = [
  "Tap Copy MCP link below",
  "Open Claude → Connectors / Integrations",
  "Add a custom MCP connector (plan dependent)",
  `Paste ${MCP_URL}`,
  "Approve ILWIR login when prompted",
  'Ask: "Find my upcoming ILWIR sessions"',
];

const AFTER_CONNECT = [
  "Ask for your profile",
  "Ask for upcoming sessions",
  "Ask to find nearby sessions",
  "Ask for match-day checklist",
];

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

function ConnectPage() {
  const [refreshKey, setRefreshKey] = useState(0);

  async function copyMcp() {
    try {
      await navigator.clipboard.writeText(MCP_URL);
      toast.success("MCP link copied", { description: MCP_URL });
    } catch {
      toast.error("Copy failed", { description: "Long-press to copy manually" });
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

  return (
    <main className="min-h-screen bg-gradient-to-b from-[#04120c] via-[#061a12] to-[#02090a] text-white pb-24">
      <div className="max-w-3xl mx-auto px-4 pt-10 sm:pt-14">
        {/* Header */}
        <div className="text-center mb-8">
          <Badge className="bg-emerald-500/10 text-emerald-300 border border-emerald-500/30 mb-4">
            <Sparkles className="w-3 h-3 mr-1" /> Ask ILWIR Connect
          </Badge>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight bg-gradient-to-r from-amber-200 via-amber-400 to-emerald-300 bg-clip-text text-transparent">
            Connect to ChatGPT or Claude
          </h1>
          <p className="mt-3 text-sm sm:text-base text-emerald-100/70 max-w-xl mx-auto">
            Bring your ILWIR sports life into your favourite AI. Baby-step setup — no passwords, no keys.
          </p>
        </div>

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
            onClick={() => window.open("https://chat.openai.com", "_blank", "noopener,noreferrer")}
          >
            <ExternalLink className="w-4 h-4 mr-2" /> Open ChatGPT
          </Button>
          <Button
            variant="outline"
            className="bg-black/40 border-emerald-500/30 hover:bg-emerald-500/10 text-emerald-100 h-12"
            onClick={() => window.open("https://claude.ai", "_blank", "noopener,noreferrer")}
          >
            <ExternalLink className="w-4 h-4 mr-2" /> Open Claude
          </Button>
        </div>

        {/* Setup tabs */}
        <Tabs defaultValue="chatgpt" className="mb-8" key={refreshKey}>
          <TabsList className="grid grid-cols-2 bg-black/40 border border-emerald-500/20">
            <TabsTrigger value="chatgpt" className="data-[state=active]:bg-emerald-500/20 data-[state=active]:text-amber-300">
              ChatGPT
            </TabsTrigger>
            <TabsTrigger value="claude" className="data-[state=active]:bg-emerald-500/20 data-[state=active]:text-amber-300">
              Claude
            </TabsTrigger>
          </TabsList>

          <TabsContent value="chatgpt">
            <GuideCard title="Connect with ChatGPT" steps={CHATGPT_STEPS} />
          </TabsContent>
          <TabsContent value="claude">
            <GuideCard title="Connect with Claude" steps={CLAUDE_STEPS} />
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
              Copy any prompt and paste it into ChatGPT or Claude after connecting.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {TEST_PROMPTS.map((p) => (
              <button
                key={p}
                onClick={() => copyPrompt(p)}
                className="w-full text-left px-3 py-2 rounded-md bg-emerald-950/40 hover:bg-emerald-500/10 border border-emerald-500/20 hover:border-amber-400/40 transition text-sm text-emerald-100 flex items-center justify-between gap-2"
              >
                <span className="font-mono">{p}</span>
                <Copy className="w-3.5 h-3.5 text-emerald-300/60 shrink-0" />
              </button>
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
        <Card className="mb-6 bg-gradient-to-br from-emerald-950/60 to-black/40 border-amber-500/20">
          <CardContent className="pt-6">
            <p className="text-sm text-emerald-100/80">
              <span className="font-semibold text-amber-300">Not connected?</span> You can still use Ask ILWIR
              inside the app. ChatGPT / Claude connection is completely optional.
            </p>
          </CardContent>
        </Card>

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

function GuideCard({ title, steps }: { title: string; steps: string[] }) {
  return (
    <Card className="mt-3 bg-black/40 border-emerald-500/20">
      <CardHeader>
        <CardTitle className="text-emerald-100">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <ol className="space-y-3">
          {steps.map((step, i) => (
            <li key={step} className="flex gap-3 text-sm text-emerald-100/90">
              <span className="w-7 h-7 rounded-full bg-gradient-to-br from-amber-400 to-amber-600 text-black flex items-center justify-center text-xs font-bold shrink-0">
                {i + 1}
              </span>
              <span className="pt-1">{step}</span>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}
