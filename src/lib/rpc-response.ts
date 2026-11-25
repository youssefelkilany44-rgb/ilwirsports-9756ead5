/** Candidate RPCs may precede regenerated database declarations. Treat their
 * wire payload as unknown until each caller's existing runtime validator accepts
 * it; an error never proves that the data is a successful receipt. */
export type UnverifiedRpcResponse = {
  data: unknown;
  error: { message: string; code?: string } | null;
};
