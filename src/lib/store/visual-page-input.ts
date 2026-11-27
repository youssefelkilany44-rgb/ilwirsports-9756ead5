import {z} from "zod";
import {isOrderReadTimestamp} from "./order-read-timestamp";
const uuid=z.string().uuid().transform(v=>v.toLowerCase());
const revision=z.number().int().positive().safe();
const timestamp=z.string().refine(isOrderReadTimestamp);
import {pageSlug,pageKind,visualDocumentSchema} from "./visual-page";
export const pageIdSchema=z.object({id:uuid}).strict();
export const pageListSchema=z.object({offset:z.number().int().min(0).max(10000).default(0),search:z.string().trim().max(100).regex(/^[a-z0-9-]*(?![\s\S])/ ).default("")}).strict();
export const pageMutationSchema=z.object({
 id:uuid,expected:z.number().int().min(0).max(2147483646),requestId:uuid,
 action:z.enum(["create","save","restore","publish","schedule","unpublish","rollback","archive","unarchive"]),
 slug:pageSlug.optional(),kind:pageKind.optional(),document:visualDocumentSchema.optional(),
 targetRevision:revision.optional(),publishAt:timestamp.optional(),
}).strict().superRefine((v,ctx)=>{
 const invalid=(message:string)=>ctx.addIssue({code:"custom",message});
 if((v.action==="create")!==(v.expected===0))invalid("Creation requires version zero.");
 if(v.action==="create"?(!v.slug||!v.kind):(v.slug!==undefined||v.kind!==undefined))invalid("Only creation accepts slug and kind.");
 if(["create","save"].includes(v.action)!==!!v.document)invalid("Creation and saving need a document.");
 if(["restore","rollback"].includes(v.action)!==!!v.targetRevision)invalid("Select a historical revision.");
 if((v.action==="schedule")!==!!v.publishAt)invalid("Scheduling requires a date.");
});
export const pageConfirmSchema=z.object({request:pageMutationSchema,token:z.string().min(1).max(512)}).strict();
export type PageMutation=z.infer<typeof pageMutationSchema>;
export const pageStateSchema=z.object({id:uuid,slug:pageSlug,kind:pageKind,version:revision,draft_revision:revision,published_revision:revision.nullable(),scheduled_revision:revision.nullable(),publish_at:timestamp.nullable(),archived:z.boolean(),updated_at:timestamp}).strict().superRefine((p,ctx)=>{
 if(p.draft_revision>p.version||[p.published_revision,p.scheduled_revision].some(r=>r!==null&&r>p.draft_revision)||(p.scheduled_revision===null)!==(p.publish_at===null)||(p.archived&&(p.published_revision!==null||p.scheduled_revision!==null)))ctx.addIssue({code:"custom",message:"Invalid page revision pointers."});
});
export const pageReceiptSchema=z.object({request_id:uuid,action:pageMutationSchema.innerType().shape.action,page:pageStateSchema}).strict();
export const pageListResultSchema=z.object({items:z.array(pageStateSchema).max(50),nextOffset:z.number().int().nonnegative().max(10000).nullable(),basis:z.literal("current_page_metadata_not_atomic_snapshot")}).strict();
export const pageDetailSchema=z.object({page:pageStateSchema,document:visualDocumentSchema,history:z.array(z.object({revision,created_at:timestamp}).strict()).max(100),history_complete:z.boolean(),basis:z.literal("version_rechecked_not_atomic_snapshot")}).strict();
export const pagePreviewSchema=z.object({request:pageMutationSchema,before:pageStateSchema.nullable(),token:z.string().min(1).max(512)}).strict();
export type PageState=z.infer<typeof pageStateSchema>;
export type PageReceipt=z.infer<typeof pageReceiptSchema>;
export const livePageAction=(action:PageMutation["action"])=>["publish","schedule","unpublish","rollback","archive","unarchive"].includes(action);
