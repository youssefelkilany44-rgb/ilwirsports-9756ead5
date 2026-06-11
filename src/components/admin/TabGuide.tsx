import { AdminTabGuide } from "@/components/admin/AdminTabGuide";
import { TAB_GUIDES, type TabGuideKey } from "@/components/admin/tab-guide-copy";

interface TabGuideProps {
  tab: TabGuideKey;
  /** Override copy if a route needs a custom variant. */
  title?: string;
  summary?: string;
  bullets?: string[];
  defaultOpen?: boolean;
}

/**
 * Dismissible info banner shown at the top of major admin tabs. Pulls its
 * copy from `tab-guide-copy.ts` so editors can tweak wording in one place.
 * Persistence (collapsed/open) reuses the existing AdminTabGuide storage.
 */
export function TabGuide({ tab, title, summary, bullets, defaultOpen }: TabGuideProps) {
  const copy = TAB_GUIDES[tab];
  if (!copy) return null;
  return (
    <AdminTabGuide
      title={title ?? copy.title}
      summary={summary ?? copy.summary}
      bullets={bullets ?? copy.bullets}
      storageKey={`tab:${tab}`}
      defaultOpen={defaultOpen}
    />
  );
}

export default TabGuide;
