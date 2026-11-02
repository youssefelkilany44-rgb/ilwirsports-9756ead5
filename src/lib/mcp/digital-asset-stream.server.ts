import { cancelResponseBodyQuietly } from "@/lib/capped-response-body.server";

const HEADER_BYTES = 512;

export class AssetStreamError extends Error {
  constructor(readonly reason: "too_large" | "incomplete") {
    super(reason);
  }
}

/** Read only the sniffing prefix, then forward the rest with backpressure. */
export async function prepareAssetStream(response: Response, maxBytes: number) {
  const declared = response.headers.get("content-length");
  if (declared !== null && (!/^\d+$/.test(declared) || !Number.isSafeInteger(Number(declared)))) {
    await cancelResponseBodyQuietly(response.body);
    throw new AssetStreamError("incomplete");
  }
  const length = declared === null ? null : Number(declared);
  if (length !== null && length > maxBytes) {
    await cancelResponseBodyQuietly(response.body);
    throw new AssetStreamError("too_large");
  }
  if (!response.body) throw new AssetStreamError("incomplete");

  const reader = response.body.getReader();
  const header = new Uint8Array(HEADER_BYTES);
  let headerLength = 0;
  let remainder: Uint8Array | undefined;
  let bytes = 0;
  let ended = false;
  let closed = false;
  let released = false;
  let failure: AssetStreamError | null = null;
  const release = () => {
    if (!released) {
      reader.releaseLock();
      released = true;
    }
  };
  const cancel = async () => {
    if (!released) {
      try {
        await reader.cancel();
      } catch {
        /* The source is already unusable. */
      }
      release();
    }
  };
  const read = async () => {
    try {
      const item = await reader.read();
      if (item.done) {
        ended = true;
        release();
        if (length !== null && bytes !== length) throw new AssetStreamError("incomplete");
        return null;
      }
      const chunk = item.value;
      if (chunk.byteLength > maxBytes - bytes) throw new AssetStreamError("too_large");
      bytes += chunk.byteLength;
      return chunk;
    } catch (error) {
      failure = error instanceof AssetStreamError ? error : new AssetStreamError("incomplete");
      await cancel();
      throw failure;
    }
  };

  try {
    while (headerLength < HEADER_BYTES && !ended) {
      const chunk = await read();
      if (chunk === null) break;
      const count = Math.min(chunk.byteLength, HEADER_BYTES - headerLength);
      header.set(chunk.subarray(0, count), headerLength);
      headerLength += count;
      if (count < chunk.byteLength) remainder = chunk.subarray(count);
    }
  } catch (error) {
    await cancel();
    throw error;
  }

  let headerPending = headerLength > 0;
  const stream = new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        try {
          if (headerPending) {
            headerPending = false;
            controller.enqueue(header.subarray(0, headerLength));
          } else if (remainder) {
            const chunk = remainder;
            remainder = undefined;
            controller.enqueue(chunk);
          } else if (ended) {
            closed = true;
            controller.close();
          } else {
            const chunk = await read();
            if (chunk === null) {
              closed = true;
              controller.close();
            } else controller.enqueue(chunk);
          }
        } catch (error) {
          controller.error(error);
        }
      },
      async cancel() {
        await cancel();
      },
    },
    { highWaterMark: 0 },
  );

  return {
    header: header.subarray(0, headerLength),
    stream,
    cancel,
    get bytes() {
      return bytes;
    },
    get complete() {
      return closed && failure === null;
    },
    get failure() {
      return failure;
    },
  };
}

/** Fail closed if Storage does not return the exact requested prefix range. */
export async function readAssetPrefix(response: Response, objectSize: number): Promise<Uint8Array> {
  const count = Math.min(HEADER_BYTES, objectSize);
  const expectedRange = `bytes 0-${count - 1}/${objectSize}`;
  if (
    response.status !== 206 ||
    response.headers.get("content-range")?.toLowerCase() !== expectedRange ||
    !response.body
  ) {
    await cancelResponseBodyQuietly(response.body);
    throw new AssetStreamError("incomplete");
  }
  const reader = response.body.getReader();
  const header = new Uint8Array(count);
  let read = 0;
  try {
    while (read < count) {
      const item = await reader.read();
      if (item.done || item.value.byteLength > count - read)
        throw new AssetStreamError("incomplete");
      header.set(item.value, read);
      read += item.value.byteLength;
    }
    return header;
  } finally {
    try {
      await reader.cancel();
    } catch {
      /* Only the prefix is needed. */
    }
    reader.releaseLock();
  }
}
