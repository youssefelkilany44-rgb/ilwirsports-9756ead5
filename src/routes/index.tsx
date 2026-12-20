import { createFileRoute, redirect } from "@tanstack/react-router";

/**
 * The public entry point.
 *
 * The app has no home page of its own: the only thing that used to answer "/"
 * was public/index.html, the Capacitor native shell, which redirects every
 * visitor to https://ilwirsports.app/?source=native. On the Worker that is a
 * loop, because the shell is served by the same Worker it redirects to.
 *
 * The public landing page already exists at /play, so the root route sends
 * visitors there rather than duplicating it. Keeping one implementation means
 * the landing content cannot drift between two routes.
 */
export const Route = createFileRoute("/")({
  beforeLoad: () => {
    throw redirect({ to: "/play", replace: true });
  },
});
