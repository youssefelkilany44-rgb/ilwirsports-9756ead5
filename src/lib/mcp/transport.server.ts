/** Central merchant transport. No changes to buyer /api/ucp/mcp. */
import mcp from "./index";
import { omniRegisteredSnapshot } from "./domains/registry";
import { createOmniScopedTransport } from "./domains/scoped-transport.server";
export const merchantMcpTransport=createOmniScopedTransport(mcp,omniRegisteredSnapshot());
