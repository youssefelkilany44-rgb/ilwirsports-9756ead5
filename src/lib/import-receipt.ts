/** Additive source binding on the existing version-1 import receipt.
 * This is a metadata consistency check, not a signed or immutable database receipt.
 */
export async function hashImportSource(url:string):Promise<string>{
 const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(url));
 return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
}
export const validImportHash=(value:unknown):value is string=>typeof value==="string"&&/^[a-f0-9]{64}$/.test(value);
