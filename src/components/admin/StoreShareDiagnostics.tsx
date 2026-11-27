import { useState, useRef } from "react";
import { useAuth } from "@/lib/auth";
import { useServerFn } from "@tanstack/react-start";
import QRCode from "qrcode";
import { inspectStoreShareFn } from "@/lib/store/share-diagnostics.functions";
import type { ShareDiagnostic, ShareInput } from "@/lib/store/share-contract";
const btn = "min-h-11 rounded-lg border border-border px-3 py-2 text-sm disabled:opacity-50";
function ScopedDiagnostics({ kind, slug }: { kind: ShareInput["kind"]; slug: string }) {
  const inspect = useServerFn(inspectStoreShareFn),
    lock = useRef(false);
  const [campaign, setCampaign] = useState(""),
    [result, setResult] = useState<ShareDiagnostic | null>(null),
    [qr, setQr] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [copied, setCopied] = useState(false);
  async function check() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setResult(null);
    setQr("");
    setCopied(false);
    try {
      const data = await inspect({
        data: { kind, slug, ...(campaign.trim() ? { campaign: campaign.trim() } : {}) },
      });
      setResult(data);
      if (data.links)
        setQr(
          await QRCode.toDataURL(data.links.url, {
            width: 240,
            margin: 2,
            errorCorrectionLevel: "M",
          }),
        );
    } catch {
      setError(
        "Could not verify the public preview. Check the publication, connection and campaign name.",
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <details className="min-w-0 rounded-xl border border-border p-3">
      <summary className="cursor-pointer text-sm font-semibold">
        Verify public share &amp; QR
      </summary>
      <p className="mt-2 text-xs text-muted-foreground">
        Checks the plain canonical URL as a public crawler. Actual messaging-app cache and preview
        rendering are not guaranteed.
      </p>
      <label className="mt-2 block text-xs">
        Optional campaign
        <input
          className="mt-1 min-h-11 w-full rounded-lg border bg-background px-3 text-sm"
          maxLength={64}
          value={campaign}
          disabled={busy}
          onChange={(e) => {
            setCampaign(e.target.value);
            setResult(null);
            setQr("");
            setCopied(false);
          }}
          placeholder="launch_2026"
        />
      </label>
      <button type="button" className={btn + " mt-2"} disabled={busy} onClick={() => void check()}>
        {busy ? "Checking public URL..." : "Check live preview"}
      </button>
      {error && (
        <p role="alert" className="mt-2 break-words text-xs text-rose-400">
          {error}
        </p>
      )}
      {result && (
        <div className="mt-3 space-y-2" aria-live="polite">
          <p className="text-sm font-semibold">
            {result.verified
              ? "Public metadata and image signature verified"
              : "Preview needs attention"}
          </p>
          <p className="break-all text-xs">{result.canonical}</p>
          <p className="text-xs">
            Page HTTP {result.status ?? "not checked"}; image HTTP{" "}
            {result.imageStatus ?? "not checked"}; cache {result.cache ?? "not reported"}.
          </p>
          {result.verified && result.image && result.imageStatus === 200 && (
            <img
              className="max-h-40 max-w-full rounded object-contain"
              src={result.image}
              referrerPolicy="no-referrer"
              alt={result.title ?? "Social artwork"}
            />
          )}
          {result.title && <p className="break-words text-sm font-semibold">{result.title}</p>}
          {result.description && <p className="break-words text-xs">{result.description}</p>}
          {result.issues.length > 0 && (
            <ul className="list-disc space-y-1 pl-5 text-xs">
              {result.issues.map((i, index) => (
                <li key={index}>{i}</li>
              ))}
            </ul>
          )}
          {result.links && (
            <>
              <input
                aria-label="Verified share URL"
                readOnly
                className="min-h-11 w-full rounded border bg-background px-2 text-xs"
                value={result.links.url}
                onFocus={(e) => e.target.select()}
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={btn}
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(result.links!.url);
                      setCopied(true);
                    } catch {
                      setError("Select and copy the verified URL manually.");
                    }
                  }}
                >
                  {copied ? "Copied" : "Copy URL"}
                </button>
                <a
                  className={btn}
                  href={result.links.whatsapp}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  WhatsApp
                </a>
                <a className={btn} href={result.links.x} target="_blank" rel="noopener noreferrer">
                  X
                </a>
              </div>
              {qr && (
                <img
                  className="h-40 w-40 rounded bg-white"
                  src={qr}
                  alt="QR code for the verified share URL"
                />
              )}
            </>
          )}
          <p className="text-xs text-muted-foreground">
            After correcting metadata, check again and use the{" "}
            <a
              href="https://developers.facebook.com/tools/debug/"
              target="_blank"
              rel="noopener noreferrer"
              className="underline"
            >
              Meta Sharing Debugger
            </a>{" "}
            if needed. This does not purge WhatsApp or other platform caches.
          </p>
        </div>
      )}
    </details>
  );
}
export function StoreShareDiagnostics(props: { kind: ShareInput["kind"]; slug: string }) {
  const { user, session, loading } = useAuth();
  if (loading || !user || !session || session.user.id !== user.id) return null;
  return <ScopedDiagnostics key={user.id + ":" + props.kind + ":" + props.slug} {...props} />;
}
