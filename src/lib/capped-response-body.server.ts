export class ResponseBodyTooLargeError extends Error {
  constructor() {
    super("Response body exceeds its configured size limit.");
    this.name = "ResponseBodyTooLargeError";
  }
}

export async function cancelResponseBodyQuietly(
  body: ReadableStream<Uint8Array> | null,
): Promise<void> {
  if (!body) return;
  try {
    await body.cancel();
  } catch {
    // The request is already being discarded; a cancellation failure does not change its result.
  }
}

/** Read at most `maxBytes`, including when the server omits or lies about Content-Length. */
export async function readCappedResponseBody(response: Response, maxBytes: number): Promise<Uint8Array> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) {
    throw new RangeError("maxBytes must be a non-negative safe integer");
  }

  const declaredLength = response.headers.get("content-length");
  if (declaredLength !== null) {
    const parsedLength = Number(declaredLength);
    if (Number.isFinite(parsedLength) && parsedLength > maxBytes) {
      await cancelResponseBodyQuietly(response.body);
      throw new ResponseBodyTooLargeError();
    }
  }

  const body = response.body;
  if (!body) return new Uint8Array(0);

  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let byteLength = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      if (value.byteLength > maxBytes - byteLength) {
        try {
          await reader.cancel();
        } catch {
          // The size limit still applies if the upstream stream cannot be cancelled cleanly.
        }
        throw new ResponseBodyTooLargeError();
      }
      chunks.push(value);
      byteLength += value.byteLength;
    }
  } catch (error) {
    if (!(error instanceof ResponseBodyTooLargeError)) {
      try {
        await reader.cancel(error);
      } catch {
        // Preserve the original stream error.
      }
    }
    throw error;
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(byteLength);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}
