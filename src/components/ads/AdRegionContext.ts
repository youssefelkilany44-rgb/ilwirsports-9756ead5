import { createContext } from "react";

// Only the server-observed CDN country can activate the narrow MY display mode.
// Null means unknown; never infer advertising jurisdiction from browser locale.
export const AdRegionContext = createContext<string | null>(null);
