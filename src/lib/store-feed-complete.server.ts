/** Strict bounded pagination for commercial feeds. Never mistake a PostgREST
 * max-rows cap, missing count, duplicate ID or changed count for a full feed.
 * Each HTTP page is independent; this is not a transactional catalogue snapshot.
 */
type Row = {id:string;[key:string]:any};
type ReadError = {code?:string;message?:string};
type Page = {data:unknown[]|null;error:ReadError|null;count:number|null};
type Result = {data:Row[]|null;error:ReadError|null};
export async function readCompleteFeedRows(
  read:(from:number,to:number)=>PromiseLike<Page>,
  maxRows=5000,
):Promise<Result>{
  const rows:Row[]=[];
  const ids=new Set<string>();
  let expected:number|undefined;
  for(let page=0;page<100;page++){
    const result=await read(rows.length,rows.length+199);
    if(result.error)return {data:null,error:result.error};
    const count=result.count;
    if(!Array.isArray(result.data)||typeof count!=="number"||!Number.isSafeInteger(count)||count<0||count>maxRows||
       (expected!==undefined&&count!==expected)||result.data.length>200||rows.length+result.data.length>count)
      throw new Error("feed_catalogue_incomplete");
    expected=count;
    for(const raw of result.data){
      const row=raw as Row;
      if(!row||typeof row.id!=="string"||!row.id||ids.has(row.id))throw new Error("feed_catalogue_duplicate_or_missing_id");
      ids.add(row.id);
      rows.push(row);
    }
    if(rows.length===expected)return {data:rows,error:null};
    if(result.data.length===0)throw new Error("feed_catalogue_incomplete");
  }
  throw new Error("feed_catalogue_page_limit");
}

/** The shared public hydrator owns projection/shape and fallback semantics.
 * This adapter gives only its child reads exact counts and bounded pagination.
 */
export function completeFeedChildClient(client:{from:(table:string)=>any}){
  let remaining=50000;
  // The hydrator may launch sibling queries together. Serialize their budget
  // accounting so each query sees the actual remaining capacity, not a stale
  // shared allowance. Per-query 5,000 and total 50,000 are explicit refusal
  // ceilings, never a partial-feed response.
  let tail:Promise<void>=Promise.resolve();
  return {from:(table:string)=>({select:(columns:string)=>({in:(column:string,ids:string[])=>{
    const current=tail.then(async()=>{
      const result=await readCompleteFeedRows((from,to)=>client.from(table).select(columns,{count:"exact"}).in(column,ids).order("id").range(from,to),Math.min(5000,remaining));
      if(result.data){
        remaining-=result.data.length;
        if(result.data.some(row=>!ids.includes(row.product_id)))throw new Error("feed_catalogue_child_mismatch");
      }
      return result;
    });
    tail=current.then(()=>undefined,()=>undefined);
    return current;
  }})})};
}
