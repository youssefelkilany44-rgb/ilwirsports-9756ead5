/**
 * Apple Universal Links — `/.well-known/apple-app-site-association`.
 *
 * Served as application/json (Apple no longer requires
 * application/pkcs7-mime). Adjust `appID` + `paths` when the iOS bundle
 * is provisioned. Keep `paths` aligned with the premium URL map in
 * `src/lib/routes.ts`.
 */
import { createFileRoute } from "@tanstack/react-router";

const AASA = {
  applinks: {
    apps: [],
    details: [
      {
        // Replace TEAMID + bundle id when the iOS app is provisioned.
        appID: "TEAMID.app.ilwirsports",
        paths: [
          "/u/*",
          "/session/*",
          "/join/*",
          "/club/*",
          "/clubs/*",
          "/invite/*",
          "/ref/*",
          "/deen/*",
          "/store/*",
          "/host",
          "/elite",
          "/verify/*",
          "/discover",
          "/saved",
          "NOT /api/*",
          "NOT /admin/*",
        ],
      },
    ],
  },
  webcredentials: {
    apps: ["TEAMID.app.ilwirsports"],
  },
  appclips: {
    apps: ["TEAMID.app.ilwirsports.Clip"],
  },
};

export const Route = createFileRoute("/.well-known/apple-app-site-association")({
  server: {
    handlers: {
      GET: async () =>
        new Response(JSON.stringify(AASA), {
          headers: {
            "content-type": "application/json",
            "cache-control": "public, max-age=3600",
          },
        }),
    },
  },
});
