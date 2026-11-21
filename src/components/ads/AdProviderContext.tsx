import { createContext } from "react";
import {
  DEFAULT_AD_PROVIDER_SETTINGS,
  type PublicAdProviderSettings,
} from "@/lib/ad-provider";

/** SSR-consistent provider for every ad placement, including nested article readers. */
export const AdProviderContext = createContext<PublicAdProviderSettings>(
  DEFAULT_AD_PROVIDER_SETTINGS,
);
