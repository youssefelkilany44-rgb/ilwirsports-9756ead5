/**
 * /u/<handle> — premium public profile landing.
 *
 * Resolves a username to a profile id and shows a minimal cinematic
 * preview card. (The full profile UI lives behind auth in `/_tabs/profile`;
 * this is the shareable public face.)
 */
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";
import { resolveUserHandle } from "@/lib/slug.functions";
import { APP_BRAND, shareUrl } from "@/lib/routes";

export const Route = createFileRoute("/u/$handle")({
  loader: async ({ params }) => {
    const res = await resolveUserHandle({ data: { handle: params.handle } });
    if (!res.id) throw notFound();
    return { handle: res.handle, displayName: res.displayName };
  },
  head: ({ params, loaderData }) => {
    const name = loaderData?.displayName ?? params.handle;
    const ogImage = `https://ilwirsports.app/api/public/og/user/${params.handle}`;
    return {
      meta: [
        { title: `${name} — ${APP_BRAND}` },
        { name: "description", content: `${name} on ILWIR SPORTS. No Ego. Just ILWIR.` },
        { property: "og:title", content: `${name} — ${APP_BRAND}` },
        { property: "og:description", content: "A premium, prayer-aware sports identity on ILWIR." },
        { property: "og:url", content: shareUrl.user(params.handle) },
        { property: "og:image", content: ogImage },
        { property: "og:image:width", content: "1200" },
        { property: "og:image:height", content: "630" },
        { property: "og:type", content: "profile" },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: `${name} — ${APP_BRAND}` },
        { name: "twitter:description", content: "A premium, prayer-aware sports identity on ILWIR." },
        { name: "twitter:image", content: ogImage },
      ],
      links: [{ rel: "canonical", href: shareUrl.user(params.handle) }],
      scripts: [
        {
          type: "application/ld+json",
          children: JSON.stringify({
            "@context": "https://schema.org",
            "@type": "ProfilePage",
            url: shareUrl.user(params.handle),
            mainEntity: {
              "@type": "Person",
              name,
              alternateName: `@${params.handle}`,
              identifier: params.handle,
              url: shareUrl.user(params.handle),
            },
          }),
        },
      ],
    };
  },
  notFoundComponent: () => (
    <div className="grid min-h-dvh place-items-center bg-background px-6 text-center">
      <div>
        <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-emerald-glow">{APP_BRAND}</p>
        <h1 className="mt-3 font-display text-3xl font-bold text-pearl">No such player</h1>
        <p className="mt-2 text-sm text-mist">This ILWIR handle isn't taken yet.</p>
        <Link to="/login" className="mt-6 inline-block rounded-full bg-gradient-to-r from-emerald-core to-emerald-glow px-6 py-3 font-display text-xs font-bold uppercase tracking-[0.2em] text-background">
          Claim yours
        </Link>
      </div>
    </div>
  ),
  component: PublicProfilePage,
});

function PublicProfilePage() {
  const { handle, displayName } = Route.useLoaderData();
  const resolve = useServerFn(resolveUserHandle);
  const { data } = useQuery({
    queryKey: ["u", handle],
    queryFn: () => resolve({ data: { handle } }),
    initialData: { id: null as string | null, handle, displayName },
  });
  const name = data.displayName ?? handle;
  return (
    <div className="relative min-h-dvh bg-background">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 h-[40vh]"
        style={{
          background: "radial-gradient(60% 60% at 50% 0%, oklch(0.42 0.12 160 / 0.32), transparent 70%)",
        }}
      />
      <main className="relative z-10 mx-auto max-w-md px-6 pt-20 text-center">
        <p className="text-[10px] font-bold uppercase tracking-[0.35em] text-emerald-glow">{APP_BRAND}</p>
        <h1 className="mt-4 font-display text-4xl font-bold text-pearl">{name}</h1>
        <p className="mt-1 text-sm text-mist">@{handle}</p>

        <div className="mt-8 rounded-3xl border border-emerald-core/30 bg-card/60 p-6 backdrop-blur-xl">
          <Sparkles className="mx-auto h-5 w-5 text-gold" />
          <p className="mt-3 font-display text-sm font-bold text-pearl">No Ego. Just ILWIR.</p>
          <p className="mt-2 text-[12px] text-mist">
            A premium, prayer-aware sports identity. Sign in to follow, message, or invite to a session.
          </p>
          <Link
            to="/login"
            className="mt-5 inline-block rounded-full bg-gradient-to-r from-emerald-core to-emerald-glow px-6 py-3 font-display text-xs font-bold uppercase tracking-[0.2em] text-background"
          >
            Open ILWIR
          </Link>
        </div>
      </main>
    </div>
  );
}
