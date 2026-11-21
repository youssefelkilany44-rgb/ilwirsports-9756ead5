import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

const SIGN_MARKER = "/storage/v1/object/sign/chat-media/";
const VIEW_TTL_SECONDS = 10 * 60; // 10 minutes: limits link reuse after access is withdrawn

/** Extracts the object path from a stored chat-media signed URL, or null. */
export function chatMediaPathFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const i = url.indexOf(SIGN_MARKER);
  if (i < 0) return null;
  const rest = url.slice(i + SIGN_MARKER.length).split("?")[0];
  try {
    return decodeURIComponent(rest);
  } catch {
    return null;
  }
}

/**
 * Stored chat-media links are short-lived. At render time we re-sign the
 * object with the viewer's own session, so storage RLS (current session
 * membership) decides access — removed participants lose access.
 */
export function useFreshChatMediaUrl(url: string | null | undefined): string | null {
  const path = chatMediaPathFromUrl(url);
  const [fresh, setFresh] = useState<string | null>(path ? null : (url ?? null));
  useEffect(() => {
    if (!path) {
      setFresh(url ?? null);
      return;
    }
    let cancelled = false;
    supabase.storage
      .from("chat-media")
      .createSignedUrl(path, VIEW_TTL_SECONDS)
      .then(({ data }) => {
        if (!cancelled) setFresh(data?.signedUrl ?? null);
      });
    return () => {
      cancelled = true;
    };
  }, [url, path]);
  return fresh;
}
