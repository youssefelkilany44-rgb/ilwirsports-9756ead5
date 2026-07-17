import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import type { ConfigEnv, PluginOption, UserConfig } from "vite";

// Local Windows visual-QA config. The production config remains untouched;
// this only omits @lovable.dev/mcp-js, whose path containment check rejects
// Windows backslashes before Vite can start.
const createConfig = defineConfig({
  tanstackStart: {
    server: { entry: "server" },
  },
  vite: {
    optimizeDeps: {
      include: [
        "qrcode",
        "html-to-image",
        "@capacitor/core",
        "@capacitor/share",
        "@capacitor/filesystem",
      ],
    },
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

export default async function previewConfig(env: ConfigEnv): Promise<UserConfig> {
  const config = await createConfig(env);
  if (env.command === "serve" && config.plugins) {
    config.plugins = removeDuplicateSourceInjector(config.plugins);
  }
  return config;
}
