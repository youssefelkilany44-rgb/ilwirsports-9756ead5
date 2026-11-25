import type { OmniVerifiedPrincipal } from "./principal.server";
export const MERCHANT_GUIDANCE_URL = "https://ilwirsports.app/.mcp/merchant-guidance.md";
export const TOOL_MANIFEST_URL = "https://ilwirsports.app/.mcp/list-tools";
export function hasMerchantGuidanceAccess(p: OmniVerifiedPrincipal): boolean {
  return (
    p.authenticated === true &&
    (p.staffRoles.includes("admin") || p.staffRoles.includes("super_admin"))
  );
}
export const MERCHANT_GUIDANCE_BODY =
  [
    "# ILWIR SPORTS — Authorized merchant agent guidance",
    "Version 1.0.0. Admin guidance; access does not authorize every operation or record.",
    "",
    "1. Authenticate to https://ilwirsports.app/mcp using its advertised OAuth resource. Never paste a bearer token into tool arguments.",
    "2. Call get_my_permissions, get_mcp_health and list_tools_by_domain. Inspect the current role-filtered tools/list or " +
      TOOL_MANIFEST_URL +
      ". Use search_docs_chunks, fetch_full_docs, get_tool_help and validate_tool_payload before execution.",
    "3. Use actual record IDs from permitted list/read tools. Never substitute generic SQL, unregistered aliases or a different account to bypass ownership, RLS or role checks.",
    "4. For mutations, follow the actual tool schema and documented workflow: preview, explicit confirmation, commit, then read back authoritative state and receipts. Preserve idempotency keys, revision checks and manual editorial content. Do not treat a queued operation or provider acknowledgement as completed work.",
    "5. QA commerce mutations must use sandbox fixtures, not real customers or payments. Never expose payment credentials, private URLs or personal data. Buyer guidance is separate at https://ilwirsports.app/skill.md.",
    "6. If an operation fails or has an uncertain result, use diagnose_tool_error or omni_get_error_playbook. Read back before retrying; refresh only using the authorized OAuth client. Do not bypass an authorization or confirmation failure.",
  ].join("\n") + "\n";
export const MERCHANT_GUIDANCE =
  MERCHANT_GUIDANCE_BODY +
  "\n" +
  "This is an OAuth-protected HTTP document, not an MCP resources/list or prompts/list implementation. Source availability is not proof of deployment or provider acceptance.\n";
