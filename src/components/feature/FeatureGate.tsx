import type { ReactNode } from "react";
import { useFeatureFlag, type FeatureKey } from "@/lib/feature-flags";
import { FeatureUnavailableExperience } from "./FeatureUnavailableExperience";

export function FeatureGate({ feature, children }: { feature: FeatureKey; children: ReactNode }) {
  const flag = useFeatureFlag(feature);
  if (!flag.enabled) return <FeatureUnavailableExperience flag={flag} />;
  return <>{children}</>;
}
