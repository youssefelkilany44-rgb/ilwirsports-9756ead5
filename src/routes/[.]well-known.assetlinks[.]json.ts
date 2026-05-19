/**
 * Android App Links — `/.well-known/assetlinks.json`.
 *
 * Replace `package_name` + `sha256_cert_fingerprints` when the Android
 * app is provisioned and signed. Keep this endpoint cacheable but not
 * forever — fingerprints rotate.
 */
import { createFileRoute } from "@tanstack/react-router";

const ASSETLINKS = [
  {
    relation: [
      "delegate_permission/common.handle_all_urls",
      "delegate_permission/common.get_login_creds",
    ],
    target: {
      namespace: "android_app",
      package_name: "app.ilwirsports",
      // Replace with real SHA-256 fingerprints (upload + release keys).
      sha256_cert_fingerprints: [
        "AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99",
      ],
    },
  },
];

export const Route = createFileRoute("/.well-known/assetlinks.json")({
  server: {
    handlers: {
      GET: async () =>
        new Response(JSON.stringify(ASSETLINKS), {
          headers: {
            "content-type": "application/json",
            "cache-control": "public, max-age=3600",
          },
        }),
    },
  },
});
