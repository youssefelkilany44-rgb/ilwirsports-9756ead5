import {z} from "zod";
import {pageSlug,pageKind,visualDocumentSchema} from "./visual-page";
export const pageIdSchema=z.object({id:z.string().uuid()}).strict();
export const pageListSchema=z.object({offset:z.number().int().min(0).max(10000).default(0),search:z.string().trim().max(100).regex(/^[a-z0-9-]*$/).default("")}).strict();
export const pageMutationSchema=z.object({
 id:z.string().uuid(),expected:z.number().int().min(0),requestId:z.string().uuid(),
 action:z.enum(["create","save","restore","publish","schedule","unpublish","rollback","archive","unarchive"]),
 slug:pageSlug.optional(),kind:pageKind.optional(),document:visualDocumentSchema.optional(),
 targetRevision:z.number().int().positive().optional(),publishAt:z.string().datetime({offset:true}).optional(),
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
export type PageState={id:string;slug:string;kind:z.infer<typeof pageKind>;version:number;draft_revision:number;published_revision:number|null;scheduled_revision:number|null;publish_at:string|null;archived:boolean;updated_at:string};
export type PageReceipt={request_id:string;action:PageMutation["action"];page:PageState};
export const livePageAction=(action:PageMutation["action"])=>["publish","schedule","unpublish","rollback","archive","unarchive"].includes(action);
