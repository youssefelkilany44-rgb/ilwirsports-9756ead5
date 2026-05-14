import type { ReactNode } from "react";
import { useFeatureFlag, type FeatureKey } from "@/lib/feature-flags";
import { ComingSoonScreen } from "./ComingSoonScreen";

export function FeatureGate({
  feature,
  children,
}: {
  feature: FeatureKey;
  children: ReactNode;
}) {
  const flag = useFeatureFlag(feature);
  if (!flag.enabled) return <ComingSoonScreen flag={flag} />;
  return <>{children}</>;
}
