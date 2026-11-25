import { lazy, Suspense, type ReactNode } from "react";
import { useRouterState } from "@tanstack/react-router";
import { VisualPageRenderer } from "./VisualPageRenderer";
import type { LoadedEntityTemplate } from "@/lib/store/visual-template.loader";
import type { TemplateEntity } from "@/lib/store/visual-template-input";
import { parseVisualTemplatePreview } from "@/lib/store/visual-template-preview";
const AuthenticatedTemplatePreview = lazy(() =>
  import("./AuthenticatedTemplatePreview").then((module) => ({
    default: module.AuthenticatedTemplatePreview,
  })),
);

/** Public reads retain the native journey; private preview code loads only on explicit preview URLs. */
export function EntityTemplateLayout({
  entity,
  template,
  children,
}: {
  entity: TemplateEntity;
  template?: LoadedEntityTemplate;
  children: ReactNode;
}) {
  const search = useRouterState({ select: (state) => state.location.searchStr });
  const request = parseVisualTemplatePreview(search);
  const released = template ? (
    <VisualPageRenderer
      document={template.document}
      products={template.products}
      articles={template.articles}
      collections={template.collections}
      entityContent={children}
      showTitle={false}
    />
  ) : (
    <>{children}</>
  );
  if (!request) return released;
  return (
    <Suspense fallback={released}>
      <AuthenticatedTemplatePreview entity={entity} request={request} fallback={released}>
        {children}
      </AuthenticatedTemplatePreview>
    </Suspense>
  );
}
