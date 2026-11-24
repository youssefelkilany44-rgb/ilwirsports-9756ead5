import {describe,it,expect,vi} from "vitest";
import {readCompleteFeedRows,completeFeedChildClient} from "@/lib/store-feed-complete.server";
describe("complete commercial feed reads",()=>{
  it("continues through server-clipped pages until exact count is met",async()=>{
    const all=Array.from({length:403},(_,i)=>({id:String(i)}));
    const read=vi.fn(async(from:number,to:number)=>({data:all.slice(from,Math.min(from+73,to+1)),error:null,count:all.length}));
    expect(await readCompleteFeedRows(read)).toEqual({data:all,error:null});
    expect(read.mock.calls[1][0]).toBe(73);
  });
  it.each([null,-1,5001,1.5])("rejects unknown or over-budget count %s",async count=>{
    await expect(readCompleteFeedRows(async()=>({data:[],error:null,count}))).rejects.toThrow("feed_catalogue_incomplete");
  });
  it("rejects duplicate IDs, changed counts and unexpectedly empty pages",async()=>{
    await expect(readCompleteFeedRows(async()=>({data:[{id:"a"}],error:null,count:2}))).rejects.toThrow("duplicate");
    await expect(readCompleteFeedRows(async from=>({data:[{id:String(from)}],error:null,count:from?3:2}))).rejects.toThrow("incomplete");
    await expect(readCompleteFeedRows(async()=>({data:[],error:null,count:1}))).rejects.toThrow("incomplete");
  });
  it("preserves database failure and rejects cross-parent children",async()=>{
    const error={code:"42703",message:"missing column"};
    expect(await readCompleteFeedRows(async()=>({data:null,error,count:null}))).toEqual({data:null,error});
    const q:any={select:()=>q,in:()=>q,order:()=>q,range:async()=>({data:[{id:"v",product_id:"wrong"}],error:null,count:1})};
    await expect(completeFeedChildClient({from:()=>q}).from("store_public_product_variants").select("id, product_id").in("product_id",["p"])).rejects.toThrow("child_mismatch");
  });
});
