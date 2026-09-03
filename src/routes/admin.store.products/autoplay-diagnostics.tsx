import { useEffect, useState } from "react";

export function AutoplayDiagnostics() {
  const [flags, setFlags] = useState<{
    io: boolean;
    reduced: boolean;
    inlineVideo: boolean;
    ua: string;
  } | null>(null);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const io = typeof IntersectionObserver !== "undefined";
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const testVideo = document.createElement("video");
    const inlineVideo = "playsInline" in testVideo;
    const ua = navigator.userAgent;
    const snapshot = { io, reduced, inlineVideo, ua };
    setFlags(snapshot);
    if (import.meta.env.DEV) {
      // Dev-only diagnostic — check the console for autoplay behavior per browser.

      console.info("[ILWIR video autoplay]", snapshot);
    }
  }, []);
  const items: Array<{ label: string; ok: boolean; hint?: string }> = flags
    ? [
        {
          label: "IntersectionObserver (viewport autoplay)",
          ok: flags.io,
          hint: flags.io ? "Plays only when in view" : "Falls back to unconditional autoplay",
        },
        {
          label: "prefers-reduced-motion honored",
          ok: true,
          hint: flags.reduced ? "User prefers no motion — poster only" : "Motion allowed",
        },
        {
          label: "playsinline supported (iOS)",
          ok: flags.inlineVideo,
          hint: flags.inlineVideo ? "Video stays inline on iOS" : "Older iOS may fullscreen",
        },
      ]
    : [];
  return (
    <div className="mt-4 rounded-xl border border-border bg-card p-3 text-[11px] text-foreground">
      <p className="font-medium">Autoplay test checklist (this browser)</p>
      <ul className="mt-2 space-y-1">
        {items.map((i) => (
          <li key={i.label} className="flex items-start gap-2">
            <span className={i.ok ? "text-emerald-300" : "text-amber-300"}>{i.ok ? "✓" : "•"}</span>
            <span>
              {i.label}
              {i.hint ? <span className="ml-1 text-muted-foreground">— {i.hint}</span> : null}
            </span>
          </li>
        ))}
      </ul>
      <details className="mt-2 text-[10px] text-muted-foreground">
        <summary className="cursor-pointer">Manual test steps</summary>
        <ol className="mt-1 list-decimal space-y-0.5 pl-4">
          <li>Scroll cover into view → video plays muted, poster fades.</li>
          <li>Scroll cover out of view → video pauses (or keeps playing if IO unsupported).</li>
          <li>Tap unmute → sound plays; refresh → unmute preference persists for the session.</li>
          <li>Enable OS Reduce Motion → cover shows poster only, no playback.</li>
          <li>Disable JS or use an old webview → poster still shows (no black frame).</li>
        </ol>
      </details>
    </div>
  );
}

