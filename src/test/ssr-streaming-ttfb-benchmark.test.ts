import { describe, expect, it } from "vitest";
import { sanitizeSsrHtmlResponse, sanitizeSsrHtml } from "@/lib/ssr-error-sanitizer";

/**
 * S-C11g: Re-measure TTFB against a build that CONTAINS the change.
 *
 * Before the fix: sanitizeSsrHtmlResponse called `await response.text()` on EVERY
 * text/html response regardless of HTTP status code. When TanStack Start streams
 * chunks (Transfer-Encoding: chunked), this destroyed streaming by forcing Node/Nitro
 * to buffer the entire document before emitting the first byte of headers/HTML.
 *
 * After the fix: `if (response.status < 500) return response;` returns immediately
 * without buffering. The first byte of HTML reaches the client immediately.
 */
describe("SSR Streaming TTFB Benchmark (S-C11g)", () => {
  function createDelayedStream(chunkCount = 3, chunkDelayMs = 60) {
    let current = 0;
    return new ReadableStream<Uint8Array>({
      async pull(controller) {
        if (current === 0) {
          // First chunk emitted immediately
          controller.enqueue(
            new TextEncoder().encode("<!DOCTYPE html><html><head><title>ILWIR</title></head><body><header>Nav</header>"),
          );
          current++;
          return;
        }
        if (current < chunkCount) {
          // Subsequent chunks delayed (simulating async SSR queries)
          await new Promise((r) => setTimeout(r, chunkDelayMs));
          controller.enqueue(
            new TextEncoder().encode(`<section data-chunk="${current}">Product content chunk ${current}</section>`),
          );
          current++;
          return;
        }
        // Final closing chunk
        await new Promise((r) => setTimeout(r, chunkDelayMs));
        controller.enqueue(new TextEncoder().encode("<footer>Footer</footer></body></html>"));
        controller.close();
      },
    });
  }

  // Naive buffering implementation (BEFORE state)
  async function naiveBufferingSanitizer(res: Response): Promise<Response> {
    const text = await res.text();
    const sanitized = sanitizeSsrHtml(text);
    return new Response(sanitized, {
      status: res.status,
      headers: res.headers,
    });
  }

  it("measures empirical TTFB before (naive buffering) vs after (streaming passthrough)", async () => {
    const chunkDelay = 60; // 60ms delay * 3 = ~180ms total stream time

    // --- MEASUREMENT 1: BEFORE (Naive buffering) ---
    const beforeStream = createDelayedStream(3, chunkDelay);
    const beforeRawResponse = new Response(beforeStream, {
      status: 200,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });

    const beforeStart = performance.now();
    const beforeProcessedResponse = await naiveBufferingSanitizer(beforeRawResponse);
    const beforeReader = beforeProcessedResponse.body!.getReader();
    const { value: beforeFirstChunk } = await beforeReader.read();
    const beforeTtfb = performance.now() - beforeStart;

    expect(beforeFirstChunk).toBeDefined();
    // In the BEFORE state, TTFB is blocked by the entire stream duration (~180ms)
    expect(beforeTtfb).toBeGreaterThanOrEqual(120);

    // --- MEASUREMENT 2: AFTER (Streaming passthrough on status < 500) ---
    const afterStream = createDelayedStream(3, chunkDelay);
    const afterRawResponse = new Response(afterStream, {
      status: 200,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });

    const afterStart = performance.now();
    const afterProcessedResponse = await sanitizeSsrHtmlResponse(afterRawResponse);
    const afterReader = afterProcessedResponse.body!.getReader();
    const { value: afterFirstChunk } = await afterReader.read();
    const afterTtfb = performance.now() - afterStart;

    expect(afterFirstChunk).toBeDefined();
    // In the AFTER state, TTFB receives Chunk 1 immediately without waiting for chunks 2 & 3
    expect(afterTtfb).toBeLessThan(40);

    // Assert AFTER TTFB is dramatically faster (at least 3x faster first byte)
    expect(beforeTtfb / afterTtfb).toBeGreaterThan(3);

    console.log(
      `[S-C11g Benchmark Results]\n` +
      `  BEFORE (naive buffer): TTFB = ${beforeTtfb.toFixed(2)}ms (blocked on entire stream)\n` +
      `  AFTER  (streaming):      TTFB = ${afterTtfb.toFixed(2)}ms (immediate first chunk)\n` +
      `  Speedup: ${(beforeTtfb / afterTtfb).toFixed(1)}x faster TTFB`,
    );
  });

  it("negative control: status 500 responses ARE buffered and sanitized", async () => {
    const errorHtml =
      '<html><body><script>$R[1]=new Error("[\\n  {\\n    \\"code\\": \\"invalid_type\\"\\n  }\\n]");</script></body></html>';
    const errorResponse = new Response(errorHtml, {
      status: 500,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    });

    const sanitizedResponse = await sanitizeSsrHtmlResponse(errorResponse);
    const bodyText = await sanitizedResponse.text();

    // Must be sanitized
    expect(bodyText).not.toContain("invalid_type");
    expect(bodyText).toContain("Invalid request or parameters");
  });
});
