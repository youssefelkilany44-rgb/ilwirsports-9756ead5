import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it, expect } from "vitest";

/**
 * COST GUARD.
 *
 * Every LLM call in the app used to be sent with no output bound at all — no
 * `max_tokens`, no `maxOutputTokens`. A single runaway generation therefore
 * billed for as many tokens as the model felt like emitting, on a surface
 * users trigger (session motivation, player insights, recommendations).
 *
 * This test fails if any AI call site ships without an explicit output budget,
 * so the next one added cannot quietly reintroduce unbounded spend.
 */
const libDir = resolve(process.cwd(), "src/lib");

function aiCallFiles(): string[] {
  return readdirSync(libDir)
    .filter((f) => f.endsWith(".ts"))
    .filter((f) => {
      const s = readFileSync(resolve(libDir, f), "utf8");
      // A chat-completions style request body naming a model.
      return /model:\s*"(google|openai|anthropic)\//.test(s);
    });
}

describe("AI cost guards — every LLM call bounds its output", () => {
  const files = aiCallFiles();

  it("finds the AI call sites (guard is not vacuously passing)", () => {
    expect(files.length).toBeGreaterThan(5);
  });

  for (const f of files) {
    it(`${f} sets an explicit output budget`, () => {
      const s = readFileSync(resolve(libDir, f), "utf8");
      const models = (s.match(/model:\s*"(?:google|openai|anthropic)\//g) ?? []).length;
      const caps = (s.match(/max_tokens:|maxOutputTokens:|max_output_tokens:/g) ?? []).length;
      // One budget per call site.
      expect(caps).toBeGreaterThanOrEqual(models);
    });
  }

  it("keeps long-form generators generous and short-label calls tight", () => {
    const short = readFileSync(resolve(libDir, "session-motivation.functions.ts"), "utf8");
    const long = readFileSync(resolve(libDir, "admin-articles-ai.functions.ts"), "utf8");
    const shortCap = Number(/max_tokens:\s*(\d+)/.exec(short)?.[1]);
    const longCap = Number(/max_tokens:\s*(\d+)/.exec(long)?.[1]);
    expect(shortCap).toBeLessThanOrEqual(1000);
    // An article must not be truncated by an over-tight cap.
    expect(longCap).toBeGreaterThanOrEqual(4000);
  });
});
