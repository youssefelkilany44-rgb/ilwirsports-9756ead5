// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  readCappedResponseBody,
  ResponseBodyTooLargeError,
} from "@/lib/capped-response-body.server";

describe("bounded response body reader", () => {
  it("joins streamed chunks up to the exact cap", async () => {
    const response = new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array([1, 2]));
          controller.enqueue(new Uint8Array([3]));
          controller.close();
        },
      }),
    );

    await expect(readCappedResponseBody(response, 3)).resolves.toEqual(new Uint8Array([1, 2, 3]));
  });

  it("cancels a body whose actual streamed bytes exceed the cap without Content-Length", async () => {
    let cancelled = false;
    const response = new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array([1, 2]));
          controller.enqueue(new Uint8Array([3, 4]));
        },
        cancel() {
          cancelled = true;
        },
      }),
    );

    await expect(readCappedResponseBody(response, 3)).rejects.toBeInstanceOf(ResponseBodyTooLargeError);
    expect(cancelled).toBe(true);
  });

  it("rejects a declared oversized body before reading it and cancels the stream", async () => {
    let cancelled = false;
    const response = new Response(
      new ReadableStream<Uint8Array>({
        cancel() {
          cancelled = true;
        },
      }),
      { headers: { "content-length": "4" } },
    );

    await expect(readCappedResponseBody(response, 3)).rejects.toBeInstanceOf(ResponseBodyTooLargeError);
    expect(cancelled).toBe(true);
  });
});
