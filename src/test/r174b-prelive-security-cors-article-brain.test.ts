import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { EDITORIAL_TOPICS, editorialGuideGate } from "@/lib/article-editorial-autopilot-policy";
import { editorialPrompt } from "@/lib/article-editorial-autopilot.server";

function readRepo(rel: string): string {
  return readFileSync(resolve(process.cwd(), rel), "utf8");
}

describe("R174b pre-live security, AI commerce CORS, and 2,000-3,000w Article Brain", () => {
  it("requires auth and rate-limiting on Ask ILWIR Whisper voice transcription", () => {
    const src = readRepo("src/lib/ask-voice-transcribe.functions.ts");
    expect(src).toContain(".middleware([requireSupabaseAuth])");
    expect(src).toContain("allowVoiceTranscribe");
    expect(src).toContain("rate_limited");
  });

  it("blocks existing/prior-member accounts from self-granting referral memberships", () => {
    const src = readRepo("src/lib/referral.functions.ts");
    expect(src).toContain("account_too_old");
    expect(src).toContain("NEW_ACCOUNT_WINDOW_MS");
    expect(src).toContain('reason: "already_member"');
  });

  it("sanitizes magic-link redirectTo to same-origin ilwirsports.app", () => {
    const src = readRepo("src/lib/guest-account.server.ts");
    expect(src).toContain("sanitizeMagicLinkRedirect");
    expect(src).toContain("parsed.origin !== allowedOrigin");
  });

  it("serves Access-Control-Allow-Origin: * on UCP, ACP, and llms.txt discovery routes", () => {
    for (const file of [
      "src/routes/[.]well-known.ucp.ts",
      "src/routes/[.]well-known.acp[.]json.ts",
      "src/routes/llms[.]txt.ts",
      "src/routes/llms-full[.]txt.ts",
    ]) {
      expect(readRepo(file)).toContain("Access-Control-Allow-Origin");
    }
  });

  it("expands Article Brain topic bank beyond 50 topics, targets 2,000-3,000w GEO/AEO, and supports direct GEMINI_API_KEY BYOK", () => {
    expect(EDITORIAL_TOPICS.length).toBeGreaterThanOrEqual(50);
    const sample = EDITORIAL_TOPICS[0];
    const prompt = editorialPrompt(sample);
    expect(prompt.user).toContain("2,000–3,000");
    expect(prompt.user).toContain("answer-first");

    const autopilotSrc = readRepo("src/lib/article-editorial-autopilot.server.ts");
    expect(autopilotSrc).toContain("env.GEMINI_API_KEY");
    expect(autopilotSrc).toContain("max_tokens: 12000");

    // Verify a 2,600-word structured guide is accepted by editorialGuideGate
    const sections = Array.from({ length: 8 }, (_, i) => {
      const words = Array.from({ length: 320 }, (__, j) => `section${i}word${j}`).join(" ");
      return `## Section ${i + 1}\n\n${words}`;
    }).join("\n\n");
    const body_md = `${sections}\n\nWorked scenario checklist example with [Find sessions](/sessions), [Browse clubs](/clubs), and [Futsal KL](/futsal-kuala-lumpur).`;
    const problems = editorialGuideGate(sample, {
      excerpt: "A concise practical guide for Malaysian futsal players preparing for their first social match.",
      seo_title: "First Social Futsal Match Guide Malaysia",
      meta_description: "Prepare for your first social futsal match in Malaysia with a practical checklist, worked rotation scenario, and FAQs.",
      body_md,
      faq: Array.from({ length: 5 }, (_, i) => ({
        q: `Question ${i + 1}?`,
        a: `Detailed practical answer ${i + 1} with clear community guidance for first-time social futsal players in Malaysia.`,
      })),
    });
    expect(problems).not.toContain("guide_depth_outside_1100_3400");
  });
});
