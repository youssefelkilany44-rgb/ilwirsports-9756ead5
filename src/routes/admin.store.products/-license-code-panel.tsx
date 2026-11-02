import { useMemo, useState } from "react";
import type { FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { addLicenseCodes } from "@/lib/admin.functions";
import { inputCls } from "./-constants";

const MAX_BATCH_SIZE = 5000;
const MAX_CODE_LENGTH = 512;

function safeFailureMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  if (message.includes("[feature_pending_migration]")) {
    return "License code stocking is unavailable until migration M5 is applied. The codes remain in this form.";
  }
  if (message.includes("[invalid_input]")) {
    return "Check the batch limits: each code can contain 1–512 characters and a batch can contain up to 5,000 nonblank codes.";
  }
  return "The stock update could not be confirmed. The codes remain in this form. Retrying is safe; codes already added will be counted as duplicates.";
}

function countMessage(added: number, duplicates: number): string {
  const addedText = added === 1 ? "1 code was added" : `${added} codes were added`;
  const duplicateText =
    duplicates === 1 ? "1 duplicate was already stocked" : `${duplicates} duplicates were already stocked`;
  return `${addedText}; ${duplicateText}.`;
}

/** Staff-only inventory entry. Raw codes remain in component memory only. */
export function LicenseCodePanel({ productId }: { productId: string | null }) {
  const addCodes = useServerFn(addLicenseCodes);
  const [rawCodes, setRawCodes] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);

  const codes = useMemo(
    () => rawCodes.split(/\r\n|\r|\n/).map((code) => code.trim()).filter(Boolean),
    [rawCodes],
  );
  const invalidLineLength = codes.some((code) => code.length > MAX_CODE_LENGTH);
  const validationError = invalidLineLength
    ? "Each nonblank code must be 512 characters or fewer after trimming."
    : codes.length > MAX_BATCH_SIZE
      ? "A batch can contain no more than 5,000 nonblank codes."
      : rawCodes.length > 0 && codes.length === 0
        ? "Enter at least one nonblank code."
        : null;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!productId || pending || codes.length === 0 || validationError) return;

    // Freeze the textarea while the request is in flight so a successful reply
    // cannot clear a newer batch that was not included in the request.
    const submittedCount = codes.length;
    setPending(true);
    setError(null);
    setResult(null);
    try {
      const response = await addCodes({ data: { product_id: productId, codes } });
      const added = Number(response?.added);
      const duplicates = Number(response?.duplicates);
      if (
        !Number.isSafeInteger(added) ||
        added < 0 ||
        !Number.isSafeInteger(duplicates) ||
        duplicates < 0 ||
        added + duplicates !== submittedCount
      ) {
        setError(
          "The server returned an incomplete stock count. The codes remain in this form; review the stock and retry safely.",
        );
        return;
      }
      setRawCodes("");
      setResult(countMessage(added, duplicates));
    } catch (cause) {
      setError(safeFailureMessage(cause));
    } finally {
      setPending(false);
    }
  }

  if (!productId) {
    return (
      <section className="mt-4 rounded-2xl border border-border bg-card p-3 sm:col-span-2">
        <h3 className="text-[11px] uppercase tracking-widest text-foreground/80">License code stock</h3>
        <p className="mt-1 text-xs text-muted-foreground">
          Save this product first. Codes can be added after the product has an ID.
        </p>
      </section>
    );
  }

  return (
    <section className="mt-4 rounded-2xl border border-border bg-card p-3 sm:col-span-2">
      <h3 className="text-[11px] uppercase tracking-widest text-foreground/80">License code stock</h3>
      <p id="license-code-help" className="mt-1 text-xs text-muted-foreground">
        Paste one code per line. Blank lines are ignored; existing codes are reported as duplicates.
        Codes are sent to the staff-authorized stock action and are not saved in product metadata.
      </p>
      <form onSubmit={submit} className="mt-3 space-y-2">
        <label htmlFor="license-code-batch" className="sr-only">
          License codes, one per line
        </label>
        <textarea
          id="license-code-batch"
          aria-describedby="license-code-help license-code-count"
          aria-invalid={!!validationError}
          autoComplete="off"
          spellCheck={false}
          rows={7}
          disabled={pending}
          value={rawCodes}
          onChange={(event) => {
            setRawCodes(event.target.value);
            setError(null);
            setResult(null);
          }}
          className={`${inputCls} font-mono text-xs`}
          placeholder={"CODE-001\nCODE-002"}
        />
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p id="license-code-count" className="text-xs text-muted-foreground" aria-live="polite">
            {codes.length.toLocaleString()} nonblank {codes.length === 1 ? "code" : "codes"} ready · max 5,000
          </p>
          <button
            type="submit"
            disabled={pending || codes.length === 0 || !!validationError}
            className="min-h-11 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 text-sm font-medium text-emerald-100 hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {pending ? "Adding codes…" : "Add codes"}
          </button>
        </div>
        {validationError && rawCodes.length > 0 && (
          <p role="alert" className="text-sm text-amber-200">{validationError}</p>
        )}
        {error && <p role="alert" className="text-sm text-rose-200">{error}</p>}
        {result && <p role="status" className="text-sm text-emerald-200">{result}</p>}
      </form>
    </section>
  );
}
