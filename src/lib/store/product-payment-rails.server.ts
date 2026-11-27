/** Internal bridge for an already explicitly confirmed product creation.
 * No direct RPC or unbound update; existing products use the preview/confirm API. */
export type ProductPaymentRails = {hitpay:boolean;whatsapp:boolean;duitnow:boolean};
export async function saveProductPaymentRails(_client:unknown,actorId:string,productId:string,rails:ProductPaymentRails):Promise<void>{
 const {manageProductRails}=await import("./product-rail-management.server");
 const preview=await manageProductRails(actorId,{product_id:productId,payment_rails:rails});
 if(preview.state!=="preview"||preview.current.active||preview.blockers.length)throw new Error("Draft rail initialization refused.");
 // The create operation may publish afterward; do not initialize a paid draft with zero usable rails.
 if(preview.proposed.paid&&!preview.proposed.rails.some(r=>r.configuration_effective??r.effective))throw new Error("Draft requires an effective payment method before publication.");
 const receipt=await manageProductRails(actorId,{product_id:productId,payment_rails:rails,revision:preview.current.revision,configuration_revision:preview.current.configuration_revision,confirm_token:preview.confirm_token});
 if(receipt.state!=="confirmed"||receipt.read_back!=="verified")throw new Error("Draft rail receipt not verified; keep draft unpublished.");
}
