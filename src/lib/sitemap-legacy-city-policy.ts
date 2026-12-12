/**
 * Spec036 R222: align legacy flat city pages with their own SSR
 * hasCitySeoContent/noindex policy. If a city later gets real public content
 * it can rejoin the sitemap without any developer changing a static list.
 *
 * Nested /sports/<sport>/<city> pages have a separate gated sitemap.
 */
import { hasCitySeoContent, type CitySeoContentLike } from "@/lib/city-seo-content";
import { hasCityEditorialBody } from "@/lib/city-editorial-gate";
import { buildHreflangAlternates } from "@/lib/seo-i18n";
import type { SitemapEntry } from "@/lib/sitemap-shared";

export const CONDITIONAL_LEGACY_CITY_PAGES = [
  { path:"/futsal-kuala-lumpur", sportSlug:"futsal", citySlug:"kuala-lumpur" },
  { path:"/badminton-kuala-lumpur", sportSlug:"badminton", citySlug:"kuala-lumpur" },
  { path:"/football-kuala-lumpur", sportSlug:"football", citySlug:"kuala-lumpur" },
  { path:"/football-selangor", sportSlug:"football", citySlug:"selangor" },
  { path:"/football-johor", sportSlug:"football", citySlug:"johor" },
  { path:"/badminton-petaling-jaya", sportSlug:"badminton", citySlug:"petaling-jaya" },
  { path:"/padel-subang", sportSlug:"padel", citySlug:"subang" },
] as const;

const GATED_PATHS = new Set<string>(CONDITIONAL_LEGACY_CITY_PAGES.map(x=>x.path));

/**
 * Only the checked live city-page evidence may decide eligibility. A source
 * exception fails the entire sitemap so bots receive 503, never stale/false
 * success. A valid empty city page is intentionally omitted, not fabricated.
 */
export async function resolveLegacyCitySitemapEntries(
  staticEntries: readonly SitemapEntry[],
  readCity: (input:{sportSlug:string;citySlug:string})=>Promise<CitySeoContentLike|null>,
):Promise<SitemapEntry[]> {
  const ordinary=staticEntries.filter(entry=>!GATED_PATHS.has(entry.path));
  const eligible=await Promise.all(CONDITIONAL_LEGACY_CITY_PAGES.map(async entry=>{
    if(!staticEntries.some(x=>x.path===entry.path))return null;
    const city=await readCity({sportSlug:entry.sportSlug,citySlug:entry.citySlug});
    if(!hasCitySeoContent(city,entry.path))return null;
    const found=staticEntries.find(x=>x.path===entry.path)??null;
    // Pages indexed on their editorial body list their hreflang alternates,
    // built by the same helper the page head uses.
    if(!found||!hasCityEditorialBody(entry.path))return found;
    return {...found,alternates:buildHreflangAlternates(entry.path).map(a=>({hrefLang:a.hrefLang,href:a.href}))};
  }));
  return [...ordinary,...eligible.filter((entry):entry is SitemapEntry=>entry!==null)];
}
