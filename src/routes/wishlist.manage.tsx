import { createFileRoute } from "@tanstack/react-router";
import { useState, useEffect, useRef } from "react";
import { useServerFn } from "@tanstack/react-start";
import { getWishlistByToken, updateWishlistPrefsByToken } from "@/lib/store.functions";
import { CheckCircle2, XCircle, Loader2 } from "lucide-react";
import { wishlistLinkErrorMessage } from "@/lib/wishlist-link-error";
import { z } from "zod";

export const Route = createFileRoute("/wishlist/manage")({
  validateSearch: (s: Record<string, unknown>) =>
    z.object({ token: z.string().min(20).max(80) }).parse(s),
  head: () => ({
    meta: [{ title: "Manage wishlist alerts · ILWIR" }, { name: "robots", content: "noindex" }],
  }),
  component: ManageAlerts,
  errorComponent: ({ error }) => (
    <div className="mx-auto max-w-md p-6 text-pearl">
      <div className="flex items-center gap-2 text-red-300">
        <XCircle className="h-5 w-5" /> <span className="font-semibold">Link invalid</span>
      </div>
      <p className="mt-2 text-sm text-mist">{wishlistLinkErrorMessage(error)}</p>
    </div>
  ),
  notFoundComponent: () => <div className="p-6 text-pearl">Not found.</div>,
});

type Prefs = { back_in_stock: boolean; price_drop: boolean; low_stock: boolean };

function ManageAlerts() {
  const { token } = Route.useSearch();
  const get = useServerFn(getWishlistByToken);
  const upd = useServerFn(updateWishlistPrefsByToken);
  const [row, setRow] = useState<any>(null);
  const [prefs, setPrefs] = useState<Prefs>({
    back_in_stock: true,
    price_drop: true,
    low_stock: true,
  });
  const [status, setStatus] = useState<
    "validating" | "valid" | "invalid" | "saving" | "saved" | "error"
  >("validating");
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [unsubscribed, setUnsubscribed] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    get({ data: { token } })
      .then((r: any) => {
        setRow(r);
        const p: Prefs = {
          back_in_stock: !!r?.alert_prefs?.back_in_stock,
          price_drop: !!r?.alert_prefs?.price_drop,
          low_stock: !!r?.alert_prefs?.low_stock,
        };
        setPrefs(p);
        setUnsubscribed(!p.back_in_stock && !p.price_drop && !p.low_stock);
        setStatus("valid");
      })
      .catch((e: Error) => {
        setErrMsg(e.message);
        setStatus("invalid");
      });
  }, [get, token]);

  const persist = async (next: Prefs, unsubscribe = false) => {
    setStatus("saving");
    setErrMsg(null);
    try {
      const r: any = await upd({ data: { token, alert_prefs: next, unsubscribe } });
      setPrefs(r.alert_prefs);
      setUnsubscribed(
        !r.alert_prefs.back_in_stock && !r.alert_prefs.price_drop && !r.alert_prefs.low_stock,
      );
      setStatus("saved");
    } catch (e) {
      setErrMsg((e as Error).message);
      setStatus("error");
    }
  };

  const togglePref = (key: keyof Prefs, value: boolean) => {
    const next = { ...prefs, [key]: value };
    setPrefs(next);
    setUnsubscribed(!next.back_in_stock && !next.price_drop && !next.low_stock);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => persist(next, false), 350);
  };

  if (status === "validating") {
    return (
      <div className="mx-auto flex max-w-md items-center gap-2 p-6 text-mist">
        <Loader2 className="h-4 w-4 animate-spin" /> Validating your link…
      </div>
    );
  }
  if (status === "invalid") {
    return (
      <div className="mx-auto max-w-md p-6 text-pearl">
        <div className="flex items-center gap-2 text-red-300">
          <XCircle className="h-5 w-5" />{" "}
          <span className="font-semibold">Link invalid or expired</span>
        </div>
        <p className="mt-2 text-sm text-mist">{errMsg ?? "Please open the latest email link."}</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md p-6 text-pearl">
      <div className="mb-4 flex items-center gap-2 text-emerald-300">
        <CheckCircle2 className="h-5 w-5" />
        <span className="text-sm font-semibold">Link verified</span>
      </div>
      <h1 className="mb-2 font-display text-xl font-semibold">Manage wishlist alerts</h1>
      {row?.products?.title && (
        <p className="mb-6 text-sm text-mist">
          For <span className="text-amber-300">{row.products.title}</span>
          {row.guest_email ? <span className="ml-1">· {row.guest_email}</span> : null}
        </p>
      )}

      <fieldset className="space-y-3" disabled={status === "saving"}>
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
              checked={prefs[key]}
              onChange={(e) => togglePref(key, e.target.checked)}
              className="h-4 w-4 accent-amber-400"
            />
            {label}
          </label>
        ))}
      </fieldset>

      <div className="mt-6 flex items-center gap-3">
        <button
          onClick={() =>
            persist({ back_in_stock: false, price_drop: false, low_stock: false }, true)
          }
          disabled={status === "saving" || unsubscribed}
          className="rounded-full border border-border px-4 py-2 text-sm text-mist hover:text-red-300 disabled:opacity-50"
        >
          {unsubscribed ? "Unsubscribed" : "Unsubscribe from all"}
        </button>
        <div aria-live="polite" className="text-xs">
          {status === "saving" && (
            <span className="flex items-center gap-1 text-mist">
              <Loader2 className="h-3 w-3 animate-spin" /> Saving…
            </span>
          )}
          {status === "saved" && (
            <span className="flex items-center gap-1 text-emerald-300">
              <CheckCircle2 className="h-3 w-3" /> Saved
            </span>
          )}
          {status === "error" && (
            <span className="flex items-center gap-1 text-red-300">
              <XCircle className="h-3 w-3" /> {errMsg ?? "Failed to save"}
            </span>
          )}
        </div>
      </div>

      <p className="mt-6 text-xs text-mist">
        Changes save automatically. Close this page any time — you're in control.
      </p>
    </div>
  );
}
