/** Use only the configured browser environment; never fall back to production. */
export const configuredReceiptStorageOrigin = () => import.meta.env.VITE_SUPABASE_URL as string | undefined;
