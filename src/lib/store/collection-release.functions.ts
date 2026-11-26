import {createServerFn} from "@tanstack/react-start";
import {collectionPageInput,collectionSourceInput} from "./collection-release";
export const getReleasedCollectionFn=createServerFn({method:"GET"}).inputValidator((d:unknown)=>collectionPageInput.parse(d))
 .handler(async({data})=>(await import("./collection-release.server")).readPublicCollection(data));
export const getVisualCollectionsFn=createServerFn({method:"GET"}).inputValidator((d:unknown)=>collectionSourceInput.parse(d))
 .handler(async({data})=>(await import("./collection-release.server")).readVisualCollections(data));
