import {entitySocialMeta,entitySocialImage} from "@/lib/store/entity-social-meta";
import {createFileRoute,notFound} from "@tanstack/react-router";
import {readLiveVisualPageFn,getVisualCatalogFn} from "@/lib/store/visual-page.functions";
import {VisualPageRenderer} from "@/components/store/VisualPageRenderer";
import {pageSlug} from "@/lib/store/visual-page";
import {brandedUrl,APP_BRAND} from "@/lib/routes";
export const Route=createFileRoute("/pages/$slug")({
 loader:async({params})=>{
  if(!pageSlug.safeParse(params.slug).success)throw notFound();
  const page=await readLiveVisualPageFn({data:{slug:params.slug}});
  if(!page)throw notFound();
  const dynamic=page.document.nodes.filter(n=>["featured_product","product_grid","related_products"].includes(n.kind)&&n.visible!=="hidden");
  const slugs=[...new Set(dynamic.flatMap(n=>n.settings.productSlugs))].slice(0,100);
  const products=dynamic.length?await getVisualCatalogFn({data:{slugs,latest:dynamic.some(n=>n.settings.productSlugs.length===0)}}):[];
  return {page,products};
 },
 head:({loaderData})=>{
  if(!loaderData)return {meta:[{name:"robots",content:"noindex,nofollow"}]};
  const {page}=loaderData,doc=page.document;
  const canonical=brandedUrl("/pages/"+page.slug);
  const image=entitySocialImage(doc.ogImage);
  const title=doc.title+" | "+APP_BRAND;
  return {meta:[{title},{name:"description",content:doc.description},{name:"robots",content:"index,follow"},{property:"og:title",content:title},{property:"og:description",content:doc.description},{property:"og:url",content:canonical},{property:"og:type",content:"website"},...entitySocialMeta({title,description:doc.description,image})],links:[{rel:"canonical",href:canonical}]};
 },
 component:()=>{const {page,products}=Route.useLoaderData();return <main className="mx-auto max-w-7xl px-2 py-4 sm:px-6"><nav aria-label="Store navigation" className="mb-4 flex items-center justify-between px-2"><a href="/store" className="min-h-11 py-3 text-sm font-semibold">ILWIR SPORTS · Store</a></nav><VisualPageRenderer document={page.document} products={products}/></main>;},
});
