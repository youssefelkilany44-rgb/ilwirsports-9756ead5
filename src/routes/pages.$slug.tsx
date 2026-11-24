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
  const image=doc.ogImage?(doc.ogImage.startsWith("/")?brandedUrl(doc.ogImage):doc.ogImage):brandedUrl("/og-default.jpg");
  const title=doc.title+" | "+APP_BRAND;
  return {meta:[{title},{name:"description",content:doc.description},{name:"robots",content:"index,follow"},{property:"og:title",content:title},{property:"og:description",content:doc.description},{property:"og:url",content:canonical},{property:"og:image",content:image},{property:"og:type",content:"website"},{name:"twitter:card",content:"summary_large_image"},{name:"twitter:image",content:image}],links:[{rel:"canonical",href:canonical}]};
 },
 component:()=>{const {page,products}=Route.useLoaderData();return <main className="mx-auto max-w-7xl px-2 py-4 sm:px-6"><nav aria-label="Store navigation" className="mb-4 flex items-center justify-between px-2"><a href="/store" className="min-h-11 py-3 text-sm font-semibold">ILWIR SPORTS · Store</a></nav><VisualPageRenderer document={page.document} products={products}/></main>;},
});
