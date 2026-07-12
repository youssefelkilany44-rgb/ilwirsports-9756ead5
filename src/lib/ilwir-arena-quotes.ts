/**
 * @deprecated Use `@/lib/ilwir-quotes` directly. Kept as a thin re-export so
 * Arena callers keep working while the shared module is the source of truth.
 */
export {
  ILWIR_QUOTES as ILWIR_ARENA_QUOTES,
  pickIlwirQuote as pickArenaQuote,
} from "@/lib/ilwir-quotes";
