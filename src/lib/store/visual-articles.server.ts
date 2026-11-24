import {supabaseAdmin} from "@/integrations/supabase/client.server";
import {excludesNonIndexableSessionArticles} from "@/lib/session-article/visibility";
import {visualArticleSummary,type VisualArticleItem} from "./visual-sources";
export async function readVisualArticles(slugs:string[],latest:boolean):Promise<VisualArticleItem[]>{
 const now=new Date();
 const base=()=>supabaseAdmin.from("articles").select("slug,title,hero_url,excerpt,status,published_at,metadata")
 .eq("status","published").lte("published_at",now.toISOString()).or(excludesNonIndexableSessionArticles);
 const [named,recent]=await Promise.all([
  slugs.length?base().in("slug",slugs).limit(100):Promise.resolve({data:[],error:null}),
  latest?base().order("published_at",{ascending:false}).order("slug").limit(50):Promise.resolve({data:[],error:null}),
 ]);
 if(named.error||recent.error)throw new Error("Published articles unavailable.");
 const result=new Map<string,VisualArticleItem>();
 let count=0;for(const row of recent.data??[]){const item=visualArticleSummary(row,true,now.getTime());if(item&&count++<12)result.set(item.slug,item);}
 for(const row of named.data??[]){const item=visualArticleSummary(row,false,now.getTime());if(item&&!result.has(item.slug))result.set(item.slug,item);}
 return [...result.values()];
}
