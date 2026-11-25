/** Domain 5 safe error remediation. NEVER reveals hidden implementation data. */
import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { errorResult, jsonResult } from "./_admin";
import { OMNI_CONTRACT_VERSION, type OmniErrorCode } from "../domains/contracts";

const advice:Record<OmniErrorCode,{retryable:boolean;steps:string[]}> = {
  unauthenticated:{retryable:true,steps:["Reconnect to the canonical /mcp resource and re-authorize using its advertised Supabase OAuth issuer.","Do not paste a session or refresh token into a tool argument."]},
  not_permitted:{retryable:false,steps:["Confirm the actor's actual permissions with the administrator.","Use a narrower owner-scoped tool; changing a caller-supplied role field is never authorization."]},
  forbidden:{retryable:false,steps:["Use the tool described by your verified role and resource owner.","Do not retry a denied write using a generic admin CRUD alternative."]},
  invalid_input:{retryable:true,steps:["Inspect the tool's input schema from tools/list.","Correct field types and identifiers; do not guess IDs or fabricate payment evidence."]},
  not_found:{retryable:false,steps:["Use the owning domain's search/list tool to locate a genuine record.","A missing record is not permission to create a substitute."]},
  conflict:{retryable:true,steps:["Read the latest target state, invoice/stock and version.","Request a fresh preview/confirmation; do not replay a stale mutation."]},
  backend_unavailable:{retryable:true,steps:["Check the operation status and audit receipts before any mutation retry.","Inspect the server connection/health and report safe request ID."]},
  timeout:{retryable:false,steps:["The operation MAY have completed after the response deadline.","Query status/receipt with its operation ID before retrying a write."]},
  rate_limited:{retryable:true,steps:["Respect Retry-After when supplied by the server.","Reduce call frequency; do not fan out to duplicate connectors."]},
  confirmation_required:{retryable:true,steps:["Request a preview for the target action.","Present exact side effects and obtain human approval before signed confirmation."]},
  confirmation_stale:{retryable:true,steps:["Fetch fresh authoritative state and generate a new preview.","Never reuse a token from an earlier price, stock or publish revision."]},
  idempotency_conflict:{retryable:false,steps:["Read the existing operation/receipt for the supplied idempotency key.","Use a new business operation ID only when performing a genuinely distinct approved mutation."]},
  incomplete_result:{retryable:false,steps:["Treat incomplete financial/order results as unavailable, never zero or collected revenue.","Check pagination/cap/permissions and retry an authorized complete snapshot."]},
  unavailable:{retryable:false,steps:["Check deployed source SHA, client tools/list and configured capability/rail.","Do not claim a feature exists merely because a file or tool name is present."]},
};
export const codeSchema=z.enum([
  "unauthenticated","not_permitted","forbidden","invalid_input","not_found",
  "conflict","backend_unavailable","timeout","rate_limited","confirmation_required",
  "confirmation_stale","idempotency_conflict","incomplete_result","unavailable",
]);
export const errorPlaybookOutput=z.object({schema_version:z.literal(OMNI_CONTRACT_VERSION),
  code:codeSchema,retryable:z.boolean(),steps:z.array(z.string()),
  security_note:z.string()});
export default defineTool({
  name:"omni_get_error_playbook",
  title:"Resolve MCP errors safely with stable codes and recovery steps",
  description:"Read-only. Return safe remediation guidance for documented ILWIR OmniCommerce MCP errors, including stale confirmation, timeout, unavailable payment, reconnect and incomplete totals. No retry or mutation is performed.",
  inputSchema:{code:codeSchema},
  outputSchema:{result:errorPlaybookOutput},
  annotations:{readOnlyHint:true,idempotentHint:true,openWorldHint:false},
  handler:({code})=>{
    const result={schema_version:OMNI_CONTRACT_VERSION,code,
      ...advice[code],security_note:"Never reveal secrets, bypass the OAuth issuer, claim completed money movement without signed provider receipts, or retry an uncertain write blindly."};
    const parsed=errorPlaybookOutput.safeParse(result);
    if(!parsed.success)return errorResult("Error playbook could not be validated.","backend_unavailable");
    return jsonResult(parsed.data,"result");
  },
});
