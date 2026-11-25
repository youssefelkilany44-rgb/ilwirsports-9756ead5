import releaseStatus from "../tools/store-get-release-status";

/** Agent01 registers this module exactly once in the canonical composition. */
export const agent5OperationsModule = {
  domain: "merchant",
  version: "1.0.0",
  tools: [
    {
      tool: releaseStatus,
      domain: "merchant",
      version: "1.0.0",
      audience: ["store_manager", "admin", "super_admin"],
      enforcement: "handler",
      risk: "read",
      confirmation: "none",
      idempotency: "read_only",
      ownerLane: "agent5",
      description:
        "Executing build metadata and explicit pin comparison, with unverified release stages separated",
      workflow: "operations.release-status",
    },
  ],
} as const;
