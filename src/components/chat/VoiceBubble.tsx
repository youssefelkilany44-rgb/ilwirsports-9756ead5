import { useRef, useState } from "react";
import { Play, Pause } from "lucide-react";
import { useI18n } from "@/lib/i18n";

export function VoiceBubble({
  url,
  durationMs,
  mine,
}: {
  url: string;
  durationMs?: number | null;
  mine: boolean;
}) {
  const { t } = useI18n();
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  function toggle() {
    if (!audioRef.current) {
      audioRef.current = new Audio(url);
      audioRef.current.addEventListener("timeupdate", () => {
        const a = audioRef.current!;
        if (a.duration) setProgress(a.currentTime / a.duration);
      });
      audioRef.current.addEventListener("ended", () => {
        setPlaying(false);
        setProgress(0);
      });
    }
    if (playing) {
      audioRef.current.pause();
      setPlaying(false);
    } else {
      void audioRef.current.play();
      setPlaying(true);
    }
  }

  const sec = durationMs ? Math.round(durationMs / 1000) : 0;
  const bars = 20;

  return (
    <div
      className={`flex items-center gap-3 rounded-2xl px-3 py-2.5 ${
        mine
          ? "bg-gradient-emerald text-primary-foreground"
          : "border border-border bg-card text-pearl"
      }`}
    >
      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? t("chats.voice.pause") : t("chats.voice.play")}
        className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${
          mine ? "bg-white/15" : "bg-emerald-core/15 text-emerald-glow"
        }`}
      >
        {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
      </button>
      <div className="flex h-6 w-32 items-center gap-[2px]">
        {Array.from({ length: bars }).map((_, i) => {
          const filled = i / bars <= progress;
          const h = 6 + ((i * 7) % 14);
          return (
            <span
              key={i}
              style={{ height: h }}
              className={`w-[2px] rounded-full ${
                filled
                  ? mine
                    ? "bg-white"
                    : "bg-emerald-glow"
                  : mine
                    ? "bg-white/30"
                    : "bg-mist/40"
              }`}
            />
          );
        })}
      </div>
      <span className="text-[10px] font-bold tabular-nums opacity-80">
        {String(Math.floor(sec / 60)).padStart(1, "0")}:{String(sec % 60).padStart(2, "0")}
      </span>
    </div>
  );
}
