import type { ReactNode } from "react";
import { useFeatureFlag, type FeatureKey } from "@/lib/feature-flags";
import { LockedExperience } from "./LockedExperience";

export function FeatureGate({
  feature,
  children,
}: {
  feature: FeatureKey;
  children: ReactNode;
}) {
  const flag = useFeatureFlag(feature);
  if (!flag.enabled) return <LockedExperience flag={flag} />;
  return <>{children}</>;
}
