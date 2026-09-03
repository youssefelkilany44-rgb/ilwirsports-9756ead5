// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - tanstackStart, viteReact, tailwindcss, tsConfigPaths, cloudflare (build-only),
//     componentTagger (dev-only), VITE_* env injection, @ path alias, React/TanStack dedupe,
//     error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... } }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { mcpPlugin } from "@lovable.dev/mcp-js/stacks/tanstack/vite";
import { VitePWA } from "vite-plugin-pwa";
import type { ConfigEnv, Plugin, PluginOption, UserConfig } from "vite";

function createWindowsSafeMcpPlugin(): Plugin {
  const plugin = mcpPlugin();
  const configResolved = plugin.configResolved;

  // mcp-js currently compares Vite's slash-normalized root with Node's native
  // Windows path. Normalize only for this hook; Linux/Lovable is unchanged.
  if (process.platform === "win32" && typeof configResolved === "function") {
    plugin.configResolved = function configResolvedOnWindows(config) {
      return configResolved.call(this, {
        ...config,
        root: config.root.replaceAll("/", "\\"),
      });
    };
  }

  return plugin;
}

function clientOnlyPlugins(plugins: PluginOption): PluginOption {
  if (Array.isArray(plugins)) return plugins.map(clientOnlyPlugins);
  if (plugins && typeof plugins === "object") {
    return {
      ...plugins,
      applyToEnvironment(environment: { name: string }) {
        return environment.name === "client";
      },
    };
  }
  return plugins;
}

// Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
// @cloudflare/vite-plugin builds from this — wrangler.jsonc main alone is insufficient.
const createConfig = defineConfig({
  tanstackStart: {
    server: { entry: "server" },
  },
  vite: {
    optimizeDeps: {
      // Pre-bundle deps that are otherwise discovered lazily by dynamic imports.
      // Without this Vite re-optimizes mid-request and returns 504 on the
      // in-flight deps chunk (chunk-XXXX.js) until reload.
      include: [
        "qrcode",
        "html-to-image",
        "@capacitor/core",
        "@capacitor/share",
        "@capacitor/filesystem",
      ],
    },
    plugins: [
      // Exposes /mcp for external AI clients (ChatGPT, Claude, Codex).
      // Reads src/lib/mcp/index.ts and emits the HTTP + OAuth metadata routes.
      createWindowsSafeMcpPlugin(),
      // ILWIR Arena precache SW — scoped to the arena surface only.
      // Registered from a strictly-guarded wrapper (src/lib/arena-sw-register.ts)
      // and NEVER in dev/preview/iframe/?sw=off. Coexists with the existing
      // firebase-messaging-sw.js (different filename + scope, and denylisted
      // from navigation fallback).
      clientOnlyPlugins(
        VitePWA({
          // Custom filename to avoid clashing with any future /sw.js at root.
          filename: "arena-sw.js",
          registerType: "autoUpdate",
          // The wrapper module is the ONLY registrar.
          injectRegister: null,
          devOptions: { enabled: false },
          // No manifest here — the app already ships /manifest.webmanifest.
          manifest: false,

        workbox: {
          // Precache only what the arena needs: main entry HTML shell + hashed
          // JS/CSS chunks. Anything not matched is left to the network cache.
          // Bump the per-file precache ceiling so the app's large main bundle
          // (currently ~3 MB) is precached instead of failing the build.
          maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
          globPatterns: ["**/*.{js,css,html,woff2}"],

          globIgnores: [
            "**/firebase-messaging-sw.js",
            "**/sw.js",
            "**/service-worker.js",
            "**/arena-sw.js",
          ],
          navigateFallback: "/index.html",
          navigateFallbackDenylist: [
            /^\/firebase-messaging-sw\.js/,
            /^\/sw\.js/,
            /^\/service-worker\.js/,
            /^\/arena-sw\.js/,
            /^\/api\//,
            /^\/~oauth/,
          ],
          // NetworkFirst for HTML navigations so new deploys aren't pinned.
          runtimeCaching: [
            {
              urlPattern: ({ request }) => request.mode === "navigate",
              handler: "NetworkFirst",
              options: {
                cacheName: "arena-html",
                networkTimeoutSeconds: 3,
                expiration: { maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 7 },
              },
            },
            {
              urlPattern: ({ url, sameOrigin }) =>
                sameOrigin && /\/assets\/.+\.(?:js|css|woff2?)$/.test(url.pathname),
              handler: "CacheFirst",
              options: {
                cacheName: "arena-assets",
                expiration: { maxEntries: 200, maxAgeSeconds: 60 * 60 * 24 * 30 },
              },
            },
          ],
          cleanupOutdatedCaches: true,
        },
      }),
    ),
    ],

  },
});

function removeDuplicateSourceInjector(plugins: PluginOption[]): PluginOption[] {
  return plugins.flatMap((plugin) => {
    if (Array.isArray(plugin)) return [removeDuplicateSourceInjector(plugin)];
    if (
      plugin &&
      typeof plugin === "object" &&
      "name" in plugin &&
      plugin.name === "@tanstack/devtools:inject-source"
    ) {
      return [];
    }
    return [plugin];
  });
}

export default async function ilwirConfig(env: ConfigEnv): Promise<UserConfig> {
  const config = await createConfig(env);

  // Lovable and TanStack both inject development source locations. Keeping
  // both writes different data-tsd-source columns into SSR and client markup,
  // which React reports as a hydration mismatch. Lovable's tagger remains.
  if (env.command === "serve" && config.plugins) {
    config.plugins = removeDuplicateSourceInjector(config.plugins);
  }

  return config;
}
