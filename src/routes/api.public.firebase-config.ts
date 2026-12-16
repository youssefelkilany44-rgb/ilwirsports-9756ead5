import { createFileRoute } from "@tanstack/react-router";
import { bootTraceHeaders } from "@/lib/boot-trace.server";

/**
 * Serves the Firebase Web SDK config to the client and service worker.
 * All values here are *public* by design (Firebase web config is publishable
 * — the security model is enforced server-side via service account auth).
 * Kept on the server so the build can pull values from environment secrets
 * rather than hard-coding them into source.
 */
export const Route = createFileRoute("/api/public/firebase-config")({
  server: {
    handlers: {
      GET: async () => {
        const cfg = {
          apiKey: process.env.FIREBASE_API_KEY || "",
          authDomain: process.env.FIREBASE_AUTH_DOMAIN || "",
          projectId: process.env.FIREBASE_PROJECT_ID || "",
          messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID || "",
          appId: process.env.FIREBASE_APP_ID || "",
          vapidKey:
            process.env.FIREBASE_VAPID_PUBLIC_KEY ||
            "BCkCgOChVJcgJnJ3N41cRJZnUxpCphLW2_H887EeNLX3K2UclgZqQPuQ6qvEtrvl88rk1TQ9Jwzsjr5LDZDk_bo",
        };
        return Response.json(cfg, {
          headers: {
            "cache-control": "public, max-age=300",
            ...bootTraceHeaders(),
          },
        });
      },
    },
  },
});
