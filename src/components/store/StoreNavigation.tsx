import {useQuery} from "@tanstack/react-query";
import {useServerFn} from "@tanstack/react-start";
import {getReleasedStoreNavigationFn} from "@/lib/store/visual-page.functions";
import type {StoreNavigation as Navigation,NavVisibility,NavLink} from "@/lib/store/store-navigation";
const visibility:Record<NavVisibility,string>={all:"",mobile:"md:hidden",desktop:"hidden md:block"};
export function StoreNavigationRenderer({navigation,placement,preview=false,viewport}:{navigation:Navigation;placement:"header"|"footer";preview?:boolean;viewport?:"mobile"|"desktop"}){
 const visible=(v:NavVisibility)=>!viewport||v==="all"||v===viewport;
 const css=(v:NavVisibility)=>viewport?"":visibility[v];
 const entries=navigation[placement].filter(n=>visible(n.visible));
 if(!entries.length)return null;
 const linkClass="inline-flex min-h-11 min-w-0 items-center break-words rounded-lg px-3 py-2 text-sm font-medium hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold";
 const link=(l:NavLink)=>preview?<span className={linkClass}>{l.label}</span>:<a className={linkClass} href={l.href}>{l.label}</a>;
 return <nav aria-label={placement==="header"?"Store menu":"Store information"} className="mx-auto my-3 max-w-7xl min-w-0 rounded-xl border border-border bg-card/80 px-2 py-1 sm:px-4">
  <ul className="flex min-w-0 flex-wrap items-start gap-1">
   {entries.map(n=><li className={"min-w-0 max-w-full "+css(n.visible)} key={n.id}>
    {"links" in n?<details className="min-w-0 rounded-lg border border-transparent open:border-border"><summary className={linkClass+" cursor-pointer"}>{n.label}</summary><ul className="min-w-0 space-y-1 px-2 pb-2">{n.links.filter(l=>visible(l.visible)).map(l=><li key={l.id} className={css(l.visible)}>{link(l)}</li>)}</ul></details>:link(n)}
   </li>)}
  </ul>
 </nav>;
}
export function StoreNavigation({placement}:{placement:"header"|"footer"}){
 const read=useServerFn(getReleasedStoreNavigationFn);
 const query=useQuery({queryKey:["store-released-navigation"],queryFn:()=>read(),staleTime:15_000,refetchInterval:30_000,retry:false,refetchOnWindowFocus:true,refetchOnMount:true});
 // An error or expired release should not leave stale merchant links visible.
 if(query.isError||!query.data)return null;
 return <StoreNavigationRenderer navigation={query.data.navigation} placement={placement}/>;
}
