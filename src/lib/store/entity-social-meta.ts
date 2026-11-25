import {safeThemeMedia} from "./homepage-theme";
const origin="https://ilwirsports.app";
const fallback=origin+"/og-default.jpg";
export function entitySocialImage(value:unknown){
 const safe=safeThemeMedia(value);
 if(!safe)return fallback;
 const url=new URL(safe,origin);
 // Use only public raster images, not documents, SVGs, videos or signed files.
 if(!/\.(?:jpe?g|png|webp|avif|gif)$/i.test(url.pathname))return fallback;
 return url.href;
}
export function entityOwnsSocialImage(path:string){
 return /^\/(?:blog|product|pages|collections|authors)\/[a-z0-9-]+\/?$/i.test(path);
}
export function entitySocialMeta(input:{title:string;description:string;image:unknown;alt?:string}){
 const image=entitySocialImage(input.image);
 const ext=new URL(image).pathname.split(".").pop()?.toLowerCase();
 const type=ext==="jpg"||ext==="jpeg"?"image/jpeg":"image/"+ext;
 const alt=input.alt?.trim()||input.title;
 // No width/height unless known from actual inspected bytes. Root must not leak its dimensions.
 return [
 {property:"og:image",content:image},
 {property:"og:image:secure_url",content:image},
 {property:"og:image:type",content:type},
 {property:"og:image:alt",content:alt},
 {name:"twitter:card",content:"summary_large_image"},
 {name:"twitter:title",content:input.title},
 {name:"twitter:description",content:input.description},
 {name:"twitter:image",content:image},
 {name:"twitter:image:alt",content:alt},
 ];
}
