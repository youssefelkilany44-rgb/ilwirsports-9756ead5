import { defineConfig } from "@lovable.dev/vite-tanstack-config";

// Local Windows visual-QA config. The production config remains untouched;
// this only omits @lovable.dev/mcp-js, whose path containment check rejects
// Windows backslashes before Vite can start.
export default defineConfig({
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
