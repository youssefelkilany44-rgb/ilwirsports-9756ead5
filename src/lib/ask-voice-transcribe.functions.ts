/**
 * Ask ILWIR — MediaRecorder Whisper transcription fallback.
 *
 * Used when browser Web Speech API (`SpeechRecognition`) is unavailable
 * (Firefox, iOS Safari PWA, privacy browsers) or blocked on the network.
 * Fails closed cleanly when `OPENAI_API_KEY` is not configured.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const MAX_AUDIO_BYTES = 4_500_000;
const ALLOWED_LANGS = new Set(["en", "ms", "ar", "id", "tr", "ur", "fr", "zh"]);

const transcribeInputSchema = z.object({
  audioBase64: z.string().min(16).max(6_500_000),
  mimeType: z.string().trim().max(80).optional().default("audio/webm"),
  language: z.string().trim().max(12).optional(),
});

export type AskVoiceTranscribeResult =
  | { ok: true; text: string }
  | { ok: false; reason: "unconfigured" | "too_large" | "empty" | "upstream_error"; text: "" };

function extensionForMime(mime: string): string {
  const m = mime.toLowerCase();
  if (m.includes("mp4") || m.includes("m4a")) return "m4a";
  if (m.includes("ogg")) return "ogg";
  if (m.includes("wav")) return "wav";
  if (m.includes("mpeg") || m.includes("mp3")) return "mp3";
  return "webm";
}

export const transcribeAskVoiceFn = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown) => transcribeInputSchema.parse(raw))
  .handler(async ({ data }): Promise<AskVoiceTranscribeResult> => {
    const apiKey = process.env.OPENAI_API_KEY?.trim();
    if (!apiKey) {
      return { ok: false, reason: "unconfigured", text: "" };
    }

    const base64Body = data.audioBase64.includes(",")
      ? data.audioBase64.slice(data.audioBase64.indexOf(",") + 1)
      : data.audioBase64;

    const bytes = Buffer.from(base64Body, "base64");
    if (bytes.byteLength < 64) {
      return { ok: false, reason: "empty", text: "" };
    }
    if (bytes.byteLength > MAX_AUDIO_BYTES) {
      return { ok: false, reason: "too_large", text: "" };
    }

    const safeMime = data.mimeType.split(";")[0]?.trim() || "audio/webm";
    const ext = extensionForMime(safeMime);
    const form = new FormData();
    form.append("file", new Blob([bytes], { type: safeMime }), `ask-voice.${ext}`);
    form.append("model", "whisper-1");
    form.append("response_format", "json");

    const langBase = data.language?.toLowerCase().split("-")[0];
    if (langBase && ALLOWED_LANGS.has(langBase)) {
      form.append("language", langBase);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    try {
      const res = await fetch("https://api.openai.com/v1/audio/transcriptions", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}` },
        body: form,
        signal: controller.signal,
      });
      if (!res.ok) {
        return { ok: false, reason: "upstream_error", text: "" };
      }
      const json = (await res.json()) as { text?: unknown };
      const text = typeof json?.text === "string" ? json.text.trim() : "";
      if (!text) {
        return { ok: false, reason: "empty", text: "" };
      }
      return { ok: true, text };
    } catch {
      return { ok: false, reason: "upstream_error", text: "" };
    } finally {
      clearTimeout(timer);
    }
  });
