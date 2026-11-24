import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getStoreNavigationSnapshotFn } from "@/lib/store/store-navigation.functions";
import {
  navigationEntryVisibility,
  type StoreNavigation as Navigation,
  type NavVisibility,
  type NavLink,
  type NavGroup,
  type StoreNavigationSnapshot,
} from "@/lib/store/store-navigation";

const visibility: Record<NavVisibility, string> = {
  all: "",
  mobile: "md:hidden",
  desktop: "hidden md:block",
};
export function StoreNavigationRenderer({
  navigation,
  placement,
  preview = false,
  viewport,
}: {
  navigation: Navigation;
  placement: "header" | "footer";
  preview?: boolean;
  viewport?: "mobile" | "desktop";
}) {
  const visible = (v: NavVisibility) => !viewport || v === "all" || v === viewport;
  const css = (v: NavVisibility) => (viewport ? "" : visibility[v]);
  const entries = navigation[placement].flatMap<NavLink | NavGroup>((entry) => {
    const effective = navigationEntryVisibility(entry);
    if (!effective || !visible(effective)) return [];
    if ("links" in entry) {
      const links = entry.links.filter((link) => visible(link.visible));
      return links.length ? [{ ...entry, visible: effective, links }] : [];
    }
    return [entry];
  });
  if (!entries.length) return null;
  const placementVisibility = entries.every((n) => n.visible === "mobile")
    ? "mobile"
    : entries.every((n) => n.visible === "desktop")
      ? "desktop"
      : "all";
  const linkClass =
    "inline-flex min-h-11 min-w-0 items-center break-words rounded-lg px-3 py-2 text-sm font-medium hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold";
  const link = (item: NavLink) =>
    preview ? (
      <span className={linkClass}>{item.label}</span>
    ) : (
      <a className={linkClass} href={item.href}>
        {item.label}
      </a>
    );
  return (
    <nav
      aria-label={placement === "header" ? "Store menu" : "Store information"}
      className={
        "mx-auto my-3 max-w-7xl min-w-0 rounded-xl border border-border bg-card/80 px-2 py-1 sm:px-4 " +
        css(placementVisibility)
      }
    >
      <ul className="flex min-w-0 flex-wrap items-start gap-1">
        {entries.map((entry) => (
          <li className={"min-w-0 max-w-full " + css(entry.visible)} key={entry.id}>
            {"links" in entry ? (
              <details className="min-w-0 rounded-lg border border-transparent open:border-border">
                <summary className={linkClass + " cursor-pointer"}>{entry.label}</summary>
                <ul className="min-w-0 space-y-1 px-2 pb-2">
                  {entry.links.map((item) => (
                    <li key={item.id} className={css(item.visible)}>
                      {link(item)}
                    </li>
                  ))}
                </ul>
              </details>
            ) : (
              link(entry)
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function StoreNavigation({
  placement,
  initialNavigation,
}: {
  placement: "header" | "footer";
  initialNavigation?: StoreNavigationSnapshot;
}) {
  const read = useServerFn(getStoreNavigationSnapshotFn);
  const query = useQuery({
    // Eligibility changes without a revision change. A fresh loader snapshot
    // must never be masked by an older navigation query cached by another page.
    queryKey: [
      "store-released-navigation",
      initialNavigation?.checkedAt ?? null,
      initialNavigation?.revision ?? null,
      initialNavigation?.navigation ?? null,
    ],
    queryFn: () => read(),
    initialData: initialNavigation,
    initialDataUpdatedAt: initialNavigation?.checkedAt,
    staleTime: 15_000,
    gcTime: 0,
    refetchInterval: 15_000,
    retry: false,
    refetchOnWindowFocus: "always",
    refetchOnReconnect: "always",
    refetchOnMount: true,
  });
  const [expired, setExpired] = useState<StoreNavigationSnapshot | null>(null);
  useEffect(() => {
    if (!query.data) return;
    const snapshot = query.data;
    // An offline or hanging refresh cannot leave withdrawn links indefinitely.
    const timer = setTimeout(
      () => setExpired(snapshot),
      Math.min(30_000, Math.max(0, 30_000 - (Date.now() - snapshot.checkedAt))),
    );
    return () => clearTimeout(timer);
  }, [query.data]);
  if (query.isError || !query.data || expired === query.data) return null;
  return <StoreNavigationRenderer navigation={query.data.navigation} placement={placement} />;
}
