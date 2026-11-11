import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { errorResult, jsonResult, supabaseForUser } from "./_admin";
import { fingerprintConfirmState, issueConfirmToken, redeemConfirmTokens } from "./_confirm-token";
import { getPrivateLinks, setWhatsappLink } from "@/lib/lineup/lineup.server";
import { requireSessionHost } from "@/lib/session-host-ops.server";
import { digestUrl } from "@/lib/mcp/session-lineup-mcp";
import { canonicalWhatsAppGroupInvite } from "@/lib/whatsapp-group-invite";

const TOOL_NAME = "host_set_whatsapp_group";

/**
 * 023 FR-012 / FR-017 host_set_whatsapp_group: save or clear the session's WhatsApp group invite.
 * Host or ILWIR admin only. The URL is private: it is never echoed in a preview or a result, only its
 * digest is bound into the confirm token. setWhatsappLink re-validates the link and writes the audit row.
 */
export default defineTool({
  name: "host_set_whatsapp_group",
  title: "Host: save or clear the WhatsApp group link",
  description:
    "Host (or admin) only. Saves the session's WhatsApp group invite (https://chat.whatsapp.com/...) or clears it when url is empty. Only players in the session can read it later. First call returns a preview (it never echoes the link); second call with the same url and confirm_token saves it. Audited without the link.",
  inputSchema: {
    session_id: z.string().uuid(),
    url: z.string().trim().max(300),
    confirm_token: z.string().max(512).optional(),
  },
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: async ({ session_id, url, confirm_token }, ctx) => {
    const g = await requireSessionHost(ctx, session_id);
    if (!g.ok) return errorResult(g.message, g.code);
    const actorId = g.userId;
    const client = supabaseForUser(ctx);

    const rawLink = url.trim();
    const link = canonicalWhatsAppGroupInvite(rawLink);
    if (rawLink && !link) {
      return errorResult("Enter a valid WhatsApp group invite link.", "INVALID_LINK");
    }

    const current = await getPrivateLinks(client, session_id);
    if (!current.ok) return errorResult(current.message, current.code);
    const hadLink = current.whatsappUrl !== null;

    const target = `whatsapp-link:${session_id}`;
    const fingerprint = fingerprintConfirmState({
      session_id,
      action: link ? "save" : "clear",
      url_digest: digestUrl(link || null),
      had_link: hadLink,
    });

    if (!confirm_token) {
      return jsonResult(
        {
          mode: "preview",
          confirmation_required: true,
          confirm_token: issueConfirmToken({ actorId, tool: TOOL_NAME, target, fingerprint }),
          action: link ? "save" : "clear",
          currently_saved: hadLink,
          next_action:
            "Ask the host to confirm. If yes, call host_set_whatsapp_group again with the same url and the confirm_token (valid 15 minutes).",
        },
        "whatsapp_preview",
      );
    }

    const spent = await redeemConfirmTokens(client, {
      actorId,
      tool: TOOL_NAME,
      entries: [{ token: confirm_token, target, fingerprint }],
    });
    if (!spent.ok) {
      return errorResult(
        "This confirm_token cannot be used for this change (it is stale, expired or already used). Ask for a fresh preview.",
        spent.code,
      );
    }

    const saved = await setWhatsappLink(client, { sessionId: session_id, url: link || null });
    if (!saved.ok) return errorResult(saved.message, saved.code);

    return jsonResult(
      { mode: "applied", session_id, action: link ? "save" : "clear", saved: saved.saved },
      "whatsapp_group",
    );
  },
});
