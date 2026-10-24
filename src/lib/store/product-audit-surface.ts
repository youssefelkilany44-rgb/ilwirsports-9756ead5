/**
 * C2-06 · how a product audit outcome is shown to an MCP caller.
 *
 * A mutation that committed but could not write its audit row returns `audit_failed: true` with a trace id (see
 * auditProductMutation in product-authority.server.ts). This maps that outcome to top-level response fields, so an
 * assistant can tell the owner the change applied and the audit needs a look, quoting the trace id. Pure: no server
 * imports, so it is safe to use anywhere.
 */
export interface ProductAuditSurface {
  audit_failed: boolean;
  /** Present only when audit_failed is true. Same id the server log carries. */
  audit_trace_id?: string;
}

export function auditSurface(outcome: { audit_failed?: unknown; trace_id?: unknown }): ProductAuditSurface {
  if (outcome.audit_failed !== true) return { audit_failed: false };
  // A failure is never hidden. If the id is somehow missing, the failure is still reported, without an invented id.
  if (typeof outcome.trace_id === "string" && outcome.trace_id.length > 0) {
    return { audit_failed: true, audit_trace_id: outcome.trace_id };
  }
  return { audit_failed: true };
}
