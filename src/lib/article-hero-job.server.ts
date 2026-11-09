/** Request-bound work: never return while the only provider task is unawaited. */
export type HeroJobOutcome = "completed" | "failed" | "superseded";
export type HeroJobDeps = {
  apiKey: string | undefined;
  fetch: typeof fetch;
  isCurrent: () => Promise<boolean>;
  upload: (bytes: Uint8Array) => Promise<string>;
  finish: (status: "completed" | "failed", error: string | null, url?: string) => Promise<boolean>;
};

export async function runArticleHeroJob(
  prompt: string,
  quality: "low" | "medium",
  deps: HeroJobDeps,
): Promise<HeroJobOutcome> {
  try {
    if (!(await deps.isCurrent())) return "superseded";
    if (!deps.apiKey) throw new Error("Image generation is not configured.");
    // Cloudflare Worker native fetch requires the runtime receiver. Calling a
    // detached fetch as deps.fetch(...) binds `this` to the deps object and
    // throws Illegal invocation before the gateway receives any request.
    const response = await deps.fetch.call(globalThis, "https://ai.gateway.lovable.dev/v1/images/generations", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${deps.apiKey}`,
        "Content-Type": "application/json",
        "X-Lovable-AIG-SDK": "fetch",
      },
      body: JSON.stringify({
        model: "openai/gpt-image-2",
        prompt,
        size: "1536x1024",
        quality,
        n: 1,
      }),
    });
    if (!response.ok)
      throw new Error(
        `Image provider returned HTTP ${response.status}. Retry only after resolving provider errors.`,
      );
    const payload = (await response.json()) as { data?: { b64_json?: string }[] };
    const encoded = payload.data?.[0]?.b64_json;
    if (!encoded) throw new Error("Image provider returned no image.");
    const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
    // Reject empty/non-image payloads rather than storing a broken hero as success.
    const png = bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71;
    if (!png || bytes.length < 24) throw new Error("Image provider returned invalid PNG data.");
    if (!(await deps.isCurrent())) return "superseded";
    const url = await deps.upload(bytes);
    if (!url.startsWith("https://"))
      throw new Error("Image storage returned an invalid public URL.");
    return (await deps.finish("completed", null, url)) ? "completed" : "superseded";
  } catch (error) {
    const message = error instanceof Error ? error.message : "Image generation failed.";
    // Status write errors deliberately propagate, never report a persisted failure falsely.
    return (await deps.finish("failed", message.slice(0, 500))) ? "failed" : "superseded";
  }
}
