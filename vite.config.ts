// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - tanstackStart, viteReact, tailwindcss, tsConfigPaths, cloudflare (build-only),
//     componentTagger (dev-only), VITE_* env injection, @ path alias, React/TanStack dedupe,
//     error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... } }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { mcpPlugin } from "@lovable.dev/mcp-js/stacks/tanstack/vite";
import type { ConfigEnv, Plugin, PluginOption, UserConfig } from "vite";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { cityEditorialBuildReport } from "./src/lib/city-editorial-gate";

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
  // The nitro (server) environment takes sourcemap/minify from nitro's own
  // options, not from vite build options. Both were the peak-memory step
  // that OOM'd the hosted builder while "rendering chunks".
  // The wrapper's type is narrower than what it forwards to nitro (it spreads
  // the whole object into nitro()), so these runtime options are cast through.
  nitro: { sourcemap: false, minify: false } as unknown as { preset?: string },
  tanstackStart: {
    server: { entry: "server" },
    router: {
      codeSplittingOptions: {
        // Keep each route's UI states together. The default can lazily emit
        // separate component, pending, error, and not-found assets for one
        // route. Loaders stay in the critical route configuration, so data
        // fetching does not gain another network boundary.
        defaultBehavior: [["component", "pendingComponent", "errorComponent", "notFoundComponent"]],
      },
    },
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
      // NOTE: the ILWIR Arena precache SW (VitePWA, filename arena-sw.js) was
      // REMOVED 2026-09-17. Its workbox shell is a root-scope navigation
      // fallback that competed with firebase-messaging-sw.js for the "/"
      // scope — push delivery is the platform-wide contract, so the arena SW
      // was never registered (its registrar was a no-op that unregistered
      // stale copies, and the boot prune deleted its caches). Shipping a ~3MB
      // precache bundle no client ever registers is dead weight, and the
      // ArenaOfflineReadiness pill that consumed it was stuck on "Priming"
      // forever — a control that lied about its state. Offline navigation
      // still degrades through firebase-messaging-sw.js → /offline.html
      // (whose cache is now exempt from the boot prune). To restore cold
      // offline, re-add `clientOnlyPlugins(VitePWA({...}))` under a NON-ROOT
      // scope so it cannot evict the push worker.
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
  if (env.command === "build") {
    // City landing pages: print each measured editorial word count beside the
    // indexing threshold, so the margin is readable in the build log.
    for (const line of cityEditorialBuildReport()) console.log(line);
    // Build hosts may call vite directly (bypassing npm's prebuild hook).
    // STD-09: the SHA check is a hard failure only where a SHA is guaranteed
    // (CI, or an explicit REQUIRE_BUILD_SHA opt-in). Lovable's builder may have
    // neither git metadata nor GITHUB_SHA, and must never be blocked by
    // version stamping — it warns and continues there.
    const requireSha = !!(process.env.CI || process.env.REQUIRE_BUILD_SHA);
    const shaProblem = (message: string) => {
      if (requireSha) throw new Error(message);
      console.warn(`[ilwir build] WARNING: ${message} (continuing; set CI or REQUIRE_BUILD_SHA to enforce)`);
    };
    let build: unknown = undefined;
    try {
      execFileSync(process.execPath, ["scripts/bump-version.mjs"], { stdio: "pipe" });
      build = JSON.parse(readFileSync("public/version.json", "utf8")).build;
    } catch (err) {
      console.warn(
        `[ilwir build] WARNING: version stamping failed: ${(err as Error)?.message ?? String(err)}`,
      );
    }
    if (typeof build !== "string" || !/^[a-f0-9]{40}$/.test(build)) {
      shaProblem(
        "Missing build commit SHA; provide GITHUB_SHA (or a git checkout) before publishing",
      );
    } else {
      let checkoutSha = "";
      try {
        checkoutSha = execFileSync("git", ["rev-parse", "HEAD"], {
          encoding: "utf8",
          stdio: ["ignore", "pipe", "ignore"],
        }).trim();
      } catch {
        // Some build hosts export GITHUB_SHA without git metadata.
      }
      if (checkoutSha && build !== checkoutSha) {
        shaProblem("Build SHA does not match the checked-out source commit");
      }
    }
  }
  const config = await createConfig(env);

  // The hosted builder hit a V8 heap OOM while rendering the server (nitro)
  // chunks. Cut peak memory: no sourcemaps, no gzip size pass, and fewer
  // concurrent file operations. Top-level build options are inherited by
  // every environment (client, ssr, nitro).
  if (env.command === "build") {
    config.build = {
      ...config.build,
      sourcemap: false,
      reportCompressedSize: false,
      rollupOptions: {
        ...config.build?.rollupOptions,
        maxParallelFileOps: 2,
      },
    };
  }

  // Lovable and TanStack both inject development source locations. Keeping
  // both writes different data-tsd-source columns into SSR and client markup,
  // which React reports as a hydration mismatch. Lovable's tagger remains.
  if (env.command === "serve" && config.plugins) {
    config.plugins = removeDuplicateSourceInjector(config.plugins);
  }

  return config;
}
