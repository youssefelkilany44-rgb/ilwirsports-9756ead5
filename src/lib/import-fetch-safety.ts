/**
 * Spec 038 domain 15: bounded supplier downloads.
 *
 * Fetch's promise normally resolves at headers, not at the end of the body.
 * Keep one deadline across URL checks, redirects, and decoded body consumption.
 * Never buffer more than the shared 8 MiB import/rehost limit. This helper is
 * transport-only; it does not authorize drafts, publish, or attest source facts.
 */
export const MAX_IMPORT_RESPONSE_BYTES = 8 * 1024 * 1024;
// Per-runtime active download limit, not a cross-isolate or retained-heap cap.
export const MAX_ACTIVE_IMPORT_DOWNLOADS = 2;
let activeDownloads = 0;
const CREDENTIAL_HEADERS = ["authorization", "cookie", "proxy-authorization", "x-api-key", "x-connection-api-key"];
const USER_AGENT = "Mozilla/5.0 (compatible; ILWIRBot/1.0; +https://ilwirsports.app)";

function abortReason(signal: AbortSignal): unknown {
  return signal.reason ?? new DOMException("Import request aborted", "AbortError");
}

/** Also bounds a validator or test transport that does not itself accept a signal. */
function beforeDeadline<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      signal.removeEventListener("abort", onAbort);
      reject(abortReason(signal));
    };
    signal.addEventListener("abort", onAbort, { once: true });
    work.then(
      value => { signal.removeEventListener("abort", onAbort); resolve(value); },
      error => { signal.removeEventListener("abort", onAbort); reject(error); },
    );
    if (signal.aborted) onAbort();
  });
}

function cancelBody(body: ReadableStream<Uint8Array> | null): void {
  // A redirect/error may already have closed the stream. Cancellation is
  // best effort; its result must not replace the original failure.
  if (body) void body.cancel().then(() => true, () => false);
}

async function bufferResponse(response: Response, signal: AbortSignal): Promise<Response> {
  if (signal.aborted) {
    cancelBody(response.body);
    throw abortReason(signal);
  }
  const announced = response.headers.get("content-length");
  if (announced && /^\d+$/.test(announced) && Number(announced) > MAX_IMPORT_RESPONSE_BYTES) {
    cancelBody(response.body);
    throw new Error("Import response exceeds maximum size.");
  }
  if (!response.body) return response;
  const reader = response.body.getReader();
  let bytes = new Uint8Array(64 * 1024);
  let total = 0;
  let finished = false;
  try {
    for (;;) {
      if (signal.aborted) throw abortReason(signal);
      const { done, value } = await beforeDeadline(reader.read(), signal);
      if (done) break;
      if (value.byteLength > MAX_IMPORT_RESPONSE_BYTES - total) {
        throw new Error("Import response exceeds maximum size.");
      }
      const required = total + value.byteLength;
      if (required > bytes.byteLength) {
        const grown = new Uint8Array(Math.min(MAX_IMPORT_RESPONSE_BYTES, Math.max(required, bytes.byteLength * 2)));
        grown.set(bytes.subarray(0, total));
        bytes = grown;
      }
      bytes.set(value, total);
      total = required;
    }
    if (signal.aborted) throw abortReason(signal);
    // Fetch gives us decoded bytes. Do not preserve a compressed-length or
    // content-encoding header on the reconstructed, bounded response.
    const headers = new Headers(response.headers);
    headers.delete("content-encoding");
    headers.set("content-length", String(total));
    // This stream contains only the bytes already downloaded into local memory.
    // No upstream read or socket survives the helper's deadline. Avoid a final
    // full-size slice and the Response constructor's additional buffer copy.
    const buffered = bytes.subarray(0, total);
    const localBody = new ReadableStream<Uint8Array>({
      start(stream) {
        if (buffered.byteLength) stream.enqueue(buffered);
        stream.close();
      },
    });
    const bounded = new Response(localBody, {
      status: response.status, statusText: response.statusText, headers,
    });
    finished = true;
    return bounded;
  } finally {
    if (!finished) void reader.cancel().then(() => true, () => false);
    reader.releaseLock();
  }
}

export async function fetchBoundedImport(
  url: string,
  init: RequestInit | undefined,
  timeoutMs: number,
  assertSafeUrl: (url: string) => Promise<void>,
  fetchFn: typeof fetch = globalThis.fetch,
): Promise<Response> {
  if (activeDownloads >= MAX_ACTIVE_IMPORT_DOWNLOADS) {
    throw new Error("Too many requests: supplier download capacity is busy.");
  }
  activeDownloads++;
  const controller = new AbortController();
  const parentSignal = init?.signal;
  const onParentAbort = () => controller.abort(parentSignal?.reason);
  if (parentSignal?.aborted) onParentAbort();
  else parentSignal?.addEventListener("abort", onParentAbort, { once: true });
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const supplied = new Headers(init?.headers);
    const hasCredentials = CREDENTIAL_HEADERS.some(key => supplied.has(key));
    let current = url;
    for (let hop = 0; hop <= 4; hop += 1) {
      if (controller.signal.aborted) throw abortReason(controller.signal);
      await beforeDeadline(assertSafeUrl(current), controller.signal);
      if (controller.signal.aborted) throw abortReason(controller.signal);
      const pendingResponse = fetchFn(current, {
        ...init,
        signal: controller.signal,
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "text/html,application/xhtml+xml",
          ...Object.fromEntries(supplied.entries()),
        },
        redirect: "manual",
      });
      // If a transport ignores abort and resolves late, do not retain its body.
      void pendingResponse.then(response => {
        if (controller.signal.aborted) cancelBody(response.body);
      }, () => undefined);
      const response = await beforeDeadline(pendingResponse, controller.signal);
      const location = response.headers.get("location");
      if (response.status < 300 || response.status >= 400 || !location) {
        return await bufferResponse(response, controller.signal);
      }
      // Finish releasing the previous hop before opening another connection.
      if (response.body) await beforeDeadline(response.body.cancel(), controller.signal);
      if (hop === 4) throw new Error("Too many redirects");
      const next = new URL(location, current);
      if (hasCredentials && next.origin !== new URL(current).origin) {
        throw new Error("Authenticated cross-origin redirect blocked; credentials were not forwarded.");
      }
      current = next.toString();
    }
    throw new Error("Too many redirects");
  } finally {
    activeDownloads--;
    clearTimeout(timer);
    parentSignal?.removeEventListener("abort", onParentAbort);
  }
}

/** Verify the real supplier as well as any normalized target before delegation. */
export async function validateImportSourceUrls(
  original: string,
  normalized: string,
  assertSafeUrl: (url: string) => Promise<void>,
): Promise<void> {
  await assertSafeUrl(original);
  if (normalized !== original) await assertSafeUrl(normalized);
}
