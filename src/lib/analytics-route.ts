import { ANALYTICS_ROUTE_TEMPLATES } from "./analytics-route-templates";
import { isWorshipContext } from "./worship-privacy";
import { isLocaleSegment } from "./locales";

const UI_LANGUAGES = new Set(["en","ms","ar","id","tr","ur","fr"]);
type Template = { parts: string[]; safe: string; fixed: number };
const staticRoutes = new Set<string>();
const dynamicByRoot = new Map<string,Template[]>();
for (const raw of ANALYTICS_ROUTE_TEMPLATES) {
  const route=raw.replace(/\/$/,"") || "/";
  const parts=route.split("/").slice(1);
  // Locale routes are matched after normalization. Unrecognized dynamic root
  // routes are omitted instead of treating arbitrary capability text as a slug.
  if(parts[0]?.startsWith("$"))continue;
  if(!parts.some((part)=>part.startsWith("$"))){staticRoutes.add(route);continue;}
  const template={parts,safe:"/"+parts.map((part)=>part.startsWith("$")?":"+(part.slice(1)||"splat"):part).join("/"),fixed:parts.filter((part)=>!part.startsWith("$")).length};
  const group=dynamicByRoot.get(parts[0]) ?? [];group.push(template);dynamicByRoot.set(parts[0],group);
}
for(const group of dynamicByRoot.values())group.sort((a,b)=>b.fixed-a.fixed || b.parts.length-a.parts.length);

function pathname(input: unknown): string | null {
  if(typeof input!=="string" || !input || input.length>4096 || /[\u0000-\u001f\\]/.test(input))return null;
  try {
    const url=new URL(input,"https://ilwirsports.app");
    if(!["http:","https:"].includes(url.protocol))return null;
    let path=decodeURIComponent(url.pathname);
    if(/[\u0000-\u001f\\]/.test(path))return null;
    path=path.replace(/\/{2,}/g,"/").replace(/\/$/,"") || "/";
    const first=path.split("/")[1] ?? "";
    if(UI_LANGUAGES.has(first.toLowerCase()) || isLocaleSegment(first))path=path.slice(first.length+1) || "/";
    return path;
  } catch { return null; }
}

/** Raw and decoded paths are checked before any route is published. */
export function isAnalyticsWorshipRoute(input: unknown): boolean {
  return typeof input==="string" && (isWorshipContext(input) || isWorshipContext(pathname(input) ?? ""));
}

/** Keep route cohorts, never live slugs, identifiers, origins or capabilities. */
export function safeAnalyticsRoute(input: unknown): string | null {
  if(isAnalyticsWorshipRoute(input))return null;
  const path=pathname(input);
  if(path===null)return null;
  if(staticRoutes.has(path))return path;
  const parts=path.split("/").slice(1);
  for(const template of dynamicByRoot.get(parts[0]) ?? []){
    if(template.parts.length===parts.length && template.parts.every((part,i)=>part.startsWith("$")?parts[i].length>0:part===parts[i]))return template.safe;
  }
  return null;
}
