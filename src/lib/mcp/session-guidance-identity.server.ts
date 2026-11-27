import type { ToolContext } from "@lovable.dev/mcp-js";
import { z } from "zod";

const uuid = z.string().uuid();
export const sessionReadInputShape = { session_id: uuid };
export const sessionReadInputSchema = z.object(sessionReadInputShape).strict();

export function sessionReaderIdentity(ctx: ToolContext): string | null {
  try {
    if (ctx.isAuthenticated() !== true) return null;
    const identity = uuid.safeParse(ctx.getUserId());
    const token = ctx.getToken();
    return identity.success && typeof token === "string" && token.trim()
      ? identity.data.toLowerCase()
      : null;
  } catch {
    return null;
  }
}
