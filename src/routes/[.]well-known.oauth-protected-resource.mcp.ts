/**
 * R165 — RFC 9728 path-appended OAuth Protected Resource Metadata for `/mcp`
 * (`GET /.well-known/oauth-protected-resource/mcp`).
 *
 * Advertises `scopes_supported` including `offline_access` so OAuth 2.1 MCP clients
 * (ChatGPT, Claude, Gemini, Codex, Antigravity) request refresh tokens without
 * enforcing `requiredScopes` 403 rejections.
 */
import { createFileRoute } from "@tanstack/react-router";

const METADATA = {
  resource: "https://ilwirsports.app/mcp",
  authorization_servers: ["https://mvsmlwgemeyhdeaecimf.supabase.co/auth/v1"],
  bearer_methods_supported: ["header"],
  scopes_supported: ["openid", "profile", "email", "phone", "offline_access"],
};

export const Route = createFileRoute("/.well-known/oauth-protected-resource/mcp")({
  server: {
    handlers: {
      GET: async () =>
        Response.json(METADATA, {
          status: 200,
          headers: {
            "Cache-Control": "public, max-age=300",
            "Access-Control-Allow-Origin": "*",
          },
        }),
    },
  },
});
