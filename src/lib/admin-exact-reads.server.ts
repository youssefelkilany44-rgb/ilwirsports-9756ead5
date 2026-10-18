/**
 * 021 T029 / FR-015 — server-side re-export of the shared exact-read helper.
 *
 * The implementation lives in `exact-pages.ts` so a browser route (T074) can page a client query
 * with identical semantics without importing server code. Server callers keep importing from here.
 */
export { fetchAllRows, type ExactRows, type QueryFactory } from "@/lib/exact-pages";
