// Tiny IndexedDB-backed store for files we picked but haven't uploaded yet.
// Used so a failed logo/banner upload survives a page reload.

const DB_NAME = "ilwir-pending-uploads";
const STORE = "files";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function withStore<T>(
  mode: IDBTransactionMode,
  fn: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T | null> {
  try {
    const db = await openDb();
    return await new Promise<T | null>((resolve) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function savePendingFile(key: string, file: File): Promise<void> {
  await withStore("readwrite", (s) => s.put(file, key));
}

export async function loadPendingFile(key: string): Promise<File | null> {
  const v = await withStore<File>("readonly", (s) => s.get(key) as IDBRequest<File>);
  return v instanceof File || (v && (v as any).size != null && (v as any).type != null)
    ? (v as File)
    : null;
}

export async function clearPendingFile(key: string): Promise<void> {
  await withStore("readwrite", (s) => s.delete(key));
}

// PUT with progress + abort support. fetch() can't report upload progress.
export function putWithProgress(
  url: string,
  body: Blob,
  opts: {
    contentType: string;
    signal?: AbortSignal;
    onProgress?: (fraction: number) => void;
  },
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", opts.contentType);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && opts.onProgress) {
        opts.onProgress(Math.min(1, e.loaded / e.total));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        opts.onProgress?.(1);
        resolve();
      } else {
        const err = new Error(`Upload failed (${xhr.status})`) as Error & {
          status?: number;
          retryAfter?: number;
        };
        err.status = xhr.status;
        const ra = xhr.getResponseHeader("Retry-After");
        if (ra) {
          const secs = Number(ra);
          err.retryAfter = Number.isFinite(secs)
            ? secs * 1000
            : Math.max(0, new Date(ra).getTime() - Date.now());
        }
        reject(err);
      }
    };
    xhr.onerror = () => {
      const err = new Error("Network error during upload") as Error & { isNetwork?: boolean };
      err.isNetwork = true;
      reject(err);
    };
    xhr.onabort = () => reject(new DOMException("Upload cancelled", "AbortError"));
    if (opts.signal) {
      if (opts.signal.aborted) {
        xhr.abort();
        return;
      }
      opts.signal.addEventListener("abort", () => xhr.abort(), { once: true });
    }
    xhr.send(body);
  });
}
