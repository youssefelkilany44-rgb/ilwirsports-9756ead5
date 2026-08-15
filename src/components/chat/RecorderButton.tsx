import { useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";
import { useI18n } from "@/lib/i18n";

export function RecorderButton({
  onRecorded,
  disabled,
}: {
  onRecorded: (blob: Blob, durationMs: number) => void;
  disabled?: boolean;
}) {
  const { t } = useI18n();
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const recRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startRef = useRef<number>(0);
  const tickRef = useRef<number | null>(null);

  useEffect(() => () => stop(true), []);

  async function start() {
    if (disabled || recording) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : "audio/webm";
      const rec = new MediaRecorder(stream, { mimeType: mime });
      chunksRef.current = [];
      rec.ondataavailable = (e) => e.data.size && chunksRef.current.push(e.data);
      rec.onstop = () => {
        const dur = Date.now() - startRef.current;
        const blob = new Blob(chunksRef.current, { type: mime });
        stream.getTracks().forEach((t) => t.stop());
        if (blob.size > 0 && dur > 400) onRecorded(blob, dur);
      };
      rec.start();
      recRef.current = rec;
      startRef.current = Date.now();
      setRecording(true);
      setElapsed(0);
      tickRef.current = window.setInterval(() => {
        setElapsed(Date.now() - startRef.current);
      }, 100);
    } catch {
      /* mic denied */
    }
  }

  function stop(silent = false) {
    if (tickRef.current) {
      clearInterval(tickRef.current);
      tickRef.current = null;
    }
    if (recRef.current && recRef.current.state !== "inactive") {
      if (silent) recRef.current.ondataavailable = null as never;
      recRef.current.stop();
    }
    recRef.current = null;
    setRecording(false);
  }

  if (recording) {
    const sec = (elapsed / 1000).toFixed(1);
    return (
      <button
        type="button"
        onClick={() => stop()}
        className="flex h-11 items-center gap-2 rounded-full bg-destructive/15 px-4 text-[11px] font-bold uppercase tracking-[0.2em] text-destructive"
      >
        <span className="h-2 w-2 animate-pulse rounded-full bg-destructive" />
        {t("chats.recording.stop", { seconds: sec })}
        <Square className="h-3.5 w-3.5" />
      </button>
    );
  }
  return (
    <button
      type="button"
      onMouseDown={start}
      onTouchStart={start}
      onMouseUp={() => stop()}
      onTouchEnd={() => stop()}
      onMouseLeave={() => recording && stop()}
      disabled={disabled}
      className="grid h-11 w-11 place-items-center rounded-full border border-border bg-card text-mist disabled:opacity-50"
      aria-label={t("chats.recording.recordVoice")}
    >
      <Mic className="h-4 w-4" />
    </button>
  );
}
