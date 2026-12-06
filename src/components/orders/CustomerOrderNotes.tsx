import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth";
import { useI18n } from "@/lib/i18n";
import { getMyOrderNotes } from "@/lib/store/customer-order-notes.functions";

export function CustomerOrderNotes({ orderId }: { orderId: string }) {
  const { t } = useI18n();
  const { user, authConfirmed } = useAuth();
  const [open, setOpen] = useState(false);
  const fn = useServerFn(getMyOrderNotes);
  const query = useQuery({
    queryKey: ["customer-order-notes", user?.id, orderId],
    queryFn: () => fn({ data: { order_id: orderId } }),
    enabled: open && authConfirmed && !!user,
    staleTime: 0,
    gcTime: 0,
    // Private notes must never reuse another account or order's placeholder.
    placeholderData: () => undefined,
    // This ancillary panel owns its error and retry state.
    throwOnError: false,
  });
  if (!authConfirmed || !user) return null;
  return (
    <details
      className="mt-3 rounded-lg border border-border/80 bg-background/30 px-3 py-2"
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary className="min-h-11 cursor-pointer text-xs font-semibold leading-[44px] text-pearl">
        {t("hk.ordNotes")}
      </summary>
      {open &&
        (query.isError ? (
          <div role="alert" className="text-xs text-mist">
            Updates unavailable.{" "}
            <button
              type="button"
              className="min-h-11 underline"
              onClick={() => void query.refetch()}
            >
              Retry updates
            </button>
          </div>
        ) : query.isPending ? (
          <p className="text-xs text-mist">Loading updates...</p>
        ) : (
          <div className="space-y-2 pb-2">
            {query.data?.notes.length === 0 && (
              <p className="text-xs text-mist">{t("ord.notes.empty")}</p>
            )}
            {query.data?.notes.map((note) => (
              <div key={note.id} className="rounded-lg border border-border p-3 text-xs text-pearl">
                <time dateTime={note.created_at} className="text-mist">
                  {new Date(note.created_at).toLocaleString()}
                </time>
                <p className="mt-1 whitespace-pre-wrap break-words">{note.body}</p>
              </div>
            ))}
            {query.data?.has_more && (
              <p className="text-xs text-mist">Showing the latest 20 updates.</p>
            )}
          </div>
        ))}
    </details>
  );
}
