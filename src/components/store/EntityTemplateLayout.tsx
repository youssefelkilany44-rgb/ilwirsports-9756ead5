import type { ReactNode } from "react";
import { VisualPageRenderer } from "./VisualPageRenderer";
import type { LoadedEntityTemplate } from "@/lib/store/visual-template.loader";
import type { TemplateEntity } from "@/lib/store/visual-template-input";

/** Optional released presentation always retains the complete native entity journey. */
export function EntityTemplateLayout({
  template,
  children,
}: {
  entity: TemplateEntity;
  template?: LoadedEntityTemplate;
  children: ReactNode;
}) {
  if (!template) return <>{children}</>;
  return (
    <VisualPageRenderer
      document={template.document}
      products={template.products}
      articles={template.articles}
      collections={template.collections}
      entityContent={children}
      showTitle={false}
    />
  );
}
