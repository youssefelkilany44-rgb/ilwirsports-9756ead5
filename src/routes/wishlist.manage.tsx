import { createFileRoute } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { useServerFn } from "@tanstack/react-start";
import { getWishlistByToken, updateWishlistPrefsByToken } from "@/lib/store.functions";
import { z } from "zod";

export const Route = createFileRoute("/wishlist/manage")({
  validateSearch: (s: Record<string, unknown>) => z.object({ token: z.string().min(20).max(80) }).parse(s),
  head: () => ({
    meta: [{ title: "Manage wishlist alerts · ILWIR" }, { name: "robots", content: "noindex" }],
  }),
  component: ManageAlerts,
  errorComponent: ({ error }) => <div className="mx-auto max-w-md p-6 text-pearl">Link invalid: {error.message}</div>,
  notFoundComponent: () => <div className="p-6 text-pearl">Not found.</div>,
});

function ManageAlerts() {
  const { token } = Route.useSearch();
  const get = useServerFn(getWishlistByToken);
  const upd = useServerFn(updateWishlistPrefsByToken);
  const [row, setRow] = useState<any>(null);
  const [prefs, setPrefs] = useState({ back_in_stock: true, price_drop: true, low_stock: true });
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    get({ data: { token } })
      .then((r: any) => {
        setRow(r);
        setPrefs({
          back_in_stock: !!r?.alert_prefs?.back_in_stock,
          price_drop: !!r?.alert_prefs?.price_drop,
          low_stock: !!r?.alert_prefs?.low_stock,
        });
      })
      .catch((e: Error) => setErr(e.message))
      .finally(() => setLoading(false));
  }, [get, token]);

  const save = async (unsubscribe = false) => {
    setMsg(null);
    setErr(null);
    try {
      const r: any = await upd({ data: { token, alert_prefs: prefs, unsubscribe } });
      setPrefs(r.alert_prefs);
      setMsg(unsubscribe ? "Unsubscribed. You won't get any more wishlist emails." : "Preferences saved.");
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  if (loading) return <div className="p-6 text-mist">Loading…</div>;
  if (err && !row) return <div className="p-6 text-pearl">Link invalid or expired.</div>;

  return (
    <div className="mx-auto max-w-md p-6 text-pearl">
      <h1 className="mb-2 font-display text-xl font-semibold">Manage wishlist alerts</h1>
      {row?.products?.title && (
        <p className="mb-6 text-sm text-mist">
          For <span className="text-amber-300">{row.products.title}</span>
        </p>
      )}
      <fieldset className="space-y-3">
        {(
          [
            ["back_in_stock", "Email me when it's back in stock"],
            ["price_drop", "Email me when the price drops"],
            ["low_stock", "Email me when stock is running low"],
          ] as const
        ).map(([key, label]) => (
          <label key={key} className="flex items-center gap-3 text-sm">
            <input
              type="checkbox"
              checked={(prefs as any)[key]}
              onChange={(e) => setPrefs({ ...prefs, [key]: e.target.checked })}
              className="h-4 w-4 accent-amber-400"
            />
            {label}
          </label>
        ))}
      </fieldset>
      <div className="mt-6 flex gap-3">
        <button
          onClick={() => save(false)}
          className="rounded-full bg-amber-400 px-4 py-2 text-sm font-semibold text-onyx hover:bg-amber-300"
        >
          Save preferences
        </button>
        <button
          onClick={() => save(true)}
          className="rounded-full border border-border px-4 py-2 text-sm text-mist hover:text-red-300"
        >
          Unsubscribe from all
        </button>
      </div>
      {msg && <p className="mt-4 text-sm text-emerald-300">{msg}</p>}
      {err && <p className="mt-4 text-sm text-red-300">{err}</p>}
    </div>
  );
}
