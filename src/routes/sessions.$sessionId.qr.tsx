/**
 * Legacy /sessions/$sessionId/qr route.
 *
 * The canonical session detail page (/sessions/$sessionId) now embeds the
 * QR attendance pass inline for joined non-host players via
 * `QrAttendancePass`. We keep this file so any bookmarked or externally
 * shared link still resolves, but it now just redirects.
 *
 * SSR-safe, loader-free, no auth gate (cold-start safe).
 */
import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/sessions/$sessionId/qr")({
  beforeLoad: ({ params }) => {
    throw redirect({
      to: "/sessions/$sessionId",
      params: { sessionId: params.sessionId },
    });
  },
  head: () => ({
    meta: [
      { title: "Check-in QR · ILWIR" },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: () => null,
});
