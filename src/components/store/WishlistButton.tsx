/**
 * Wishlist heart button (guests + members).
 *
 * Members: toggles via toggleWishlist server fn.
 * Guests: opens an inline email-capture popover; on submit hits
 * saveGuestWishlist (public server fn) and remembers the email in
 * localStorage so future saves are one-tap.
 */
import { useEffect, useRef, useState } from "react";
import { Heart } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { toggleWishlist, saveGuestWishlist } from "@/lib/store.functions";
import { supabase } from "@/integrations/supabase/client";
import { currentUserId } from "@/lib/current-user";
import { useI18n } from "@/lib/i18n";

const GUEST_EMAIL_KEY = "ilwir_wishlist_guest_email";
const GUEST_SAVES_KEY = "ilwir_wishlist_guest_saves"; // JSON array of product_ids

function readGuestSaves(): string[] {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(localStorage.getItem(GUEST_SAVES_KEY) || "[]");
  } catch {
    return [];
  }
}
function writeGuestSaves(ids: string[]) {
  try {
    localStorage.setItem(GUEST_SAVES_KEY, JSON.stringify(ids));
  } catch {
    /* ignore */
  }
}

export function WishlistButton({
  productId,
  variant = "overlay",
  stopBubble = true,
  notify = false,
}: {
  productId: string;
  /** overlay = round icon over image; inline = full pill button */
  variant?: "overlay" | "inline";
  stopBubble?: boolean;
  /** inline variant only: relabels the pill as a back-in-stock "Notify me" action */
  notify?: boolean;
}) {
  const { t } = useI18n();
  const toggle = useServerFn(toggleWishlist);
  const saveGuest = useServerFn(saveGuestWishlist);

  const [mounted, setMounted] = useState(false);
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showCapture, setShowCapture] = useState(false);
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
    void currentUserId().then((uid) => {
      setAuthed(!!uid);
    });
    // seed guest saved state
    if (readGuestSaves().includes(productId)) setSaved(true);
    // close popover on outside click
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current) return;
      if (!rootRef.current.contains(e.target as Node)) setShowCapture(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [productId]);

  const handleClick = async (e: React.MouseEvent) => {
    if (stopBubble) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (busy || authed === null) return;

    if (authed) {
      setBusy(true);
      try {
        const r = await toggle({ data: { product_id: productId } });
        setSaved(!!(r as any)?.wished);
      } catch (err) {
        setMsg((err as Error).message);
      } finally {
        setBusy(false);
      }
      return;
    }

    // Guest path
    const stored = typeof window !== "undefined" ? localStorage.getItem(GUEST_EMAIL_KEY) : null;
    if (stored) {
      await submitGuest(stored);
    } else {
      setShowCapture((v) => !v);
    }
  };

  const submitGuest = async (guestEmail: string) => {
    setBusy(true);
    setMsg(null);
    try {
      const r = (await saveGuest({
        data: { product_id: productId, guest_email: guestEmail },
      })) as { saved: boolean; reason?: string };
      if (r.saved) {
        try {
          localStorage.setItem(GUEST_EMAIL_KEY, guestEmail);
          const arr = readGuestSaves();
          if (!arr.includes(productId)) writeGuestSaves([...arr, productId]);
        } catch {
          /* ignore */
        }
        setSaved(true);
        setShowCapture(false);
        setMsg(t("store.wishlist.savedMessage"));
      } else if (r.reason === "suppressed") {
        setMsg(t("store.wishlist.unsubscribed"));
      } else {
        setMsg(t("store.wishlist.saveFailed"));
      }
    } catch (err) {
      setMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (!mounted) return null;

  const btnBase =
    variant === "overlay"
      ? "grid h-11 w-11 place-items-center rounded-full border border-white/20 bg-black/40 text-white backdrop-blur-md transition hover:border-amber-300/70 hover:text-amber-300"
      : "inline-flex min-h-[44px] items-center gap-2 rounded-full border border-border bg-card/60 px-4 py-2 text-sm text-pearl transition hover:border-amber-300/70 hover:text-amber-300";

  return (
    <div ref={rootRef} className="relative inline-block">
      <button
        type="button"
        aria-label={
          notify && !saved
            ? t("store.notify.aria")
            : saved
              ? t("store.wishlist.savedAria")
              : t("store.wishlist.saveAria")
        }
        aria-pressed={saved}
        onClick={handleClick}
        disabled={busy}
        className={btnBase}
      >
        <Heart
          className={`h-4 w-4 ${saved ? "fill-amber-300 text-amber-300" : ""}`}
          strokeWidth={2}
        />
        {variant === "inline" && (
          <span className="text-xs font-medium">
            {notify && !saved
              ? t("store.notify")
              : saved
                ? t("store.wishlist.saved")
                : t("store.wishlist.save")}
          </span>
        )}
      </button>

      {showCapture && (
        <div
          className="absolute right-0 top-full z-30 mt-2 w-72 rounded-xl border border-amber-300/30 bg-onyx/95 p-3 text-left text-xs text-mist shadow-2xl backdrop-blur-md"
          onClick={(e) => e.stopPropagation()}
        >
          <p className="mb-2 font-semibold text-pearl">{t("store.wishlist.title")}</p>
          <p className="mb-3 text-mist/80">
            {t("store.wishlist.body")}
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const v = email.trim();
              if (v) submitGuest(v);
            }}
            className="flex gap-2"
          >
            <input
              type="email"
              required
              placeholder={t("store.wishlist.emailPlaceholder")}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="min-w-0 flex-1 rounded-md border border-border bg-black/40 px-2 py-1.5 text-xs text-pearl placeholder:text-mist focus:border-amber-300/60 focus:outline-none"
            />
            <button
              type="submit"
              disabled={busy}
              className="rounded-md bg-amber-400 px-3 py-1.5 text-xs font-semibold text-onyx hover:bg-amber-300 disabled:opacity-50"
            >
              {t("store.wishlist.save")}
            </button>
          </form>
          {msg && <p className="mt-2 text-[11px] text-amber-200/80">{msg}</p>}
        </div>
      )}
      {!showCapture && msg && saved && (
        <span className="sr-only" role="status">
          {msg}
        </span>
      )}
    </div>
  );
}
