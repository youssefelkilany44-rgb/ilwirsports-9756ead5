/**
 * Article Brain RPC contracts can precede the generated database types.
 * Keep their payload unknown until the caller's runtime checks validate it.
 * This non-discriminated boundary also prevents an ungenerated RPC's `never`
 * success type from making its checked result unreachable to TypeScript.
 */
export type ArticleRpcResult = {
  data: unknown;
  error: { message: string; code?: string } | null;
};
