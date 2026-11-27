import {z} from "zod";
import {MEDIA_MAX,mediaMimes,mediaPath,folderSchema} from "./media-library";
import {mediaReferenceCoverageSchema,mediaReferenceSourceSchema} from "./media-reference-index";
import {isOrderReadTimestamp} from "./order-read-timestamp";
const id=z.string().uuid();
const digest=z.string().regex(/^[a-f0-9]{64}(?![\s\S])/);
const timestamp=z.string().refine(isOrderReadTimestamp);
const size=z.number().int().min(12).max(MEDIA_MAX);
const count=z.number().int().nonnegative().safe();
const mime=z.enum(mediaMimes);
const focal=z.number().finite().min(0).max(1);
export const mediaCatalogAssetRow=z.object({id,sha256:digest,path:z.string(),mime,bytes:size,
 name:z.string().min(1).max(180),folder:folderSchema,alt:z.string().max(300),focal_x:focal,focal_y:focal,
 version:z.number().int().positive().safe(),archived:z.boolean()}).strict();
export const mediaCatalogAsset=mediaCatalogAssetRow.extend({publicUrl:z.string().url()}).strict();
export const mediaAssetListResult=z.object({items:z.array(mediaCatalogAsset).max(50),nextOffset:count.nullable(),total:count,
 basis:z.literal("persisted_receipts_not_fresh_storage_verification")}).strict();
const state=z.enum(["pending","processing","ready","failed","cancelled"]);
const origin=z.enum(["legacy","upload","import","derivative"]);
export const mediaCatalogJobRow=z.object({id,actor:id,name:z.string().min(1).max(180),mime,bytes:size,state,
 attempts:z.number().int().min(0).max(3),failure:z.string().nullable(),asset_id:id.nullable(),created_at:timestamp,expires_at:timestamp,origin_kind:origin}).strict();
export const mediaCatalogJob=mediaCatalogJobRow.omit({actor:true}).extend({failure:z.literal("Processing failed; inspect the authorized job status.").nullable()}).strict();
export const mediaJobListResult=z.object({items:z.array(mediaCatalogJob).max(50),nextOffset:count.nullable(),total:count}).strict();
const transform=z.object({mode:z.enum(["contain","crop"]),width:z.number().int().min(32).max(2048),height:z.number().int().min(32).max(2048),focalX:focal,focalY:focal}).strict();
const dimension=z.number().int().min(1).max(4096);
const originShape={origin_kind:origin,origin_source_id:id.nullable(),origin_source_sha:digest.nullable(),origin_url:z.string().url().max(2048).nullable(),
 origin_transform:transform.nullable(),expected_sha256:digest.nullable(),output_width:dimension.nullable(),output_height:dimension.nullable()};
export const mediaLineageRow=z.object({id,created_at:timestamp,asset_id:id,state:z.literal("ready"),...originShape}).strict();
export const mediaLineageResult=z.object({assetId:id,sha256:digest,receipts:z.array(z.object({jobId:id,createdAt:timestamp,...originShape}).strict()).max(100),truncated:z.boolean(),total:count}).strict();
export const mediaUsageResult=z.object({assetId:id,usage:z.array(z.object({surface:mediaReferenceSourceSchema,recordId:z.string().min(36).max(60),field:z.string().min(1).max(100)}).strict()).max(500),
 matchedCount:count,incompleteSources:z.array(mediaReferenceSourceSchema),complete:z.literal(false),physicalDeletionAllowed:z.literal(false),
 note:z.string(),indexAvailable:z.literal(true),coverage:z.array(mediaReferenceCoverageSchema),canBackfill:z.literal(true)}).strict();
export function canonicalMediaAsset(raw:unknown){
 const a=mediaCatalogAssetRow.parse(raw);
 if(a.path!==mediaPath(a.sha256,a.mime)||a.mime==="application/pdf")throw Error("media_catalog_unavailable");
 return a;
}

export const mediaUploadOrigin=z.object(originShape).strict();
export const mediaUploadJobRow=mediaCatalogJobRow.omit({created_at:true}).extend({
 folder:folderSchema,lease:id.nullable(),lease_until:timestamp.nullable(),...originShape
}).strict();
export const mediaUploadTicket=z.object({id,path:z.string(),token:z.string().min(1).max(8192),signedUrl:z.string().url(),expiresInSeconds:z.literal(7200)}).strict();
export const mediaUploadFinalReceipt=z.object({asset:mediaCatalogAsset,replayed:z.boolean()}).strict();
export const mediaUploadCancelReceipt=z.object({id,state:z.literal("cancelled")}).strict();
export const mediaUploadStatusReceipt=z.object({id,state,attempts:z.number().int().min(0).max(3),failure:mediaCatalogJob.shape.failure,asset:mediaCatalogAsset.nullable(),expiresAt:timestamp,origin:mediaUploadOrigin}).strict();
export const mediaUploadJobResult=z.union([mediaUploadStatusReceipt,mediaUploadFinalReceipt,mediaUploadCancelReceipt]);
export const mediaDerivativeReceipt=mediaUploadFinalReceipt.extend({sourceId:id,sourceSha256:digest,width:dimension,height:dimension}).strict();
export const mediaImportReceipt=mediaUploadFinalReceipt.extend({sourceUrl:z.string().url()}).strict();
