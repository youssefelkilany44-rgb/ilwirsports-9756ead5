import {brainInsightsSchema,type BrainInsightsReport} from "./store-brain-insights-contract";
import {assertAdmin} from "@/lib/staff-guard.server";
import {loadFeedItems} from "@/lib/store-feed.server";
import {buildStoreBrainDrafts,type StoreBrainDraft} from "@/lib/store-brain-drafts";
import {summarizeEventMoney,summarizeProductLineValues} from "@/lib/store-brain-segmented";
import {readStoreAnalyticsPages} from "@/lib/store-analytics-revenue";
type StoreAnalyticsPageResult<T>={data:T[]|null;error:{message:string;code?:string;status?:number}|null;count:number|null};
import {requireCompleteStoreBrainRows} from "@/lib/store-brain-source-health";
type Kpi = {views:number;addToCart:number;checkoutStarts:number;paidOrders:number;revenueCents:number|null;currency:string|null;aovCents:number|null;conversionRate:number|null;cartConversion:number|null};
type WishlistDemand={id:string;slug:string|null;title:string;saves:number};
type Experiment=StoreBrainDraft;
async function completePages<T extends {id:string}>(source:string,limit:number,query:(from:number,to:number)=>PromiseLike<StoreAnalyticsPageResult<T>>):Promise<T[]>{
 const result=await readStoreAnalyticsPages<T>(async(from,to)=>{
   const page=await query(from,to);
   return page.count!==null&&page.count>limit?{data:null,error:{message:"report_limit"},count:page.count}:page;
 },r=>r.id);
 if(result.error||!result.data)throw new Error("STORE_BRAIN_SOURCE_UNAVAILABLE:"+source);
 return result.data;
}
export async function readStoreBrainInsights(actorId:string,weeksAgo:number,now=new Date()):Promise<BrainInsightsReport>{
 if(!Number.isInteger(weeksAgo)||weeksAgo<0||weeksAgo>3)throw new Error("invalid_week_window");
    if(typeof actorId!=="string"||!actorId.trim()||!Number.isFinite(now.getTime()))throw new Error("invalid_reporting_context");
    await assertAdmin(actorId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { readStoreBrainFinance } = await import("@/lib/store-brain-finance.server");
    const finance = await readStoreBrainFinance(actorId,weeksAgo,now).catch(()=>({state:"unavailable" as const,reason:"Verified merchandise finance unavailable"}));
    // Preserve the rolling operational diagnostics window. Finance uses its own comparable MYT calendar cohorts.
    const windowEnd=new Date(now.getTime()-weeksAgo*7*86400_000).toISOString();
    const since=new Date(now.getTime()-(weeksAgo+1)*7*86400_000).toISOString();
    const prevSince=new Date(now.getTime()-(weeksAgo+2)*7*86400_000).toISOString();
    const previousEnd=since;

    // --- Money-path (server-decisive) --------------------------------------
    const completeMoneyEvents=await completePages("store_events",20000,(from,to)=>supabaseAdmin.from("store_events")
      .select("id,event,mode,amount_cents,currency,created_at",{count:"exact"}).in("event",["checkout_start","payment_success"])
      .gte("created_at",since).lt("created_at",windowEnd).order("created_at").order("id").range(from,to));
    const completeViewEvents=await completePages("analytics_events",20000,(from,to)=>supabaseAdmin.from("analytics_events")
      .select("id,name,props,created_at",{count:"exact"}).in("name",["product_view","store_view","cart_add"])
      .gte("created_at",since).lt("created_at",windowEnd).order("created_at").order("id").range(from,to));

    let views = 0;
    let addToCart = 0;
    let unclassifiedViewEvents=0;
    for (const ev of completeViewEvents as any[]) {
      const mode = ev.props?.mode;
      if (mode === "preview" || mode === "sandbox") continue;
      if(mode!=="live")unclassifiedViewEvents++;
      if (ev.name === "product_view" || ev.name === "store_view") views += 1;
      else if (ev.name === "cart_add") addToCart += 1;
    }

    // --- Previous 7d for trend --------------------------------------------
    const completePrevMoney=await completePages("previous_store_events",20000,(from,to)=>supabaseAdmin.from("store_events")
      .select("id,event,mode,amount_cents,currency,created_at",{count:"exact"}).eq("event","payment_success")
      .gte("created_at",prevSince).lt("created_at",previousEnd).order("created_at").order("id").range(from,to));
    const eventMoney=summarizeEventMoney(completeMoneyEvents,completePrevMoney);
    const {checkoutStarts,paidOrders}=eventMoney;
    // Legacy single-currency presentation fields remain nullable, not fabricated totals.
    const single=eventMoney.rows.length===1?eventMoney.rows[0]:null;
    const kpi: Kpi={views,addToCart,checkoutStarts,paidOrders,revenueCents:single?.valueCents??null,currency:single?.currency??null,
      aovCents:single?.aovCents??null,conversionRate:views>0?paidOrders/views:null,cartConversion:addToCart>0?paidOrders/addToCart:null};
    const revenueDeltaPct=single?.deltaPct??null;

    // --- Top / low products from order_items ------------------------------
    const orders=await completePages("paid_orders",2000,(from,to)=>supabaseAdmin.from("orders")
      .select("id,status,currency,created_at,payment_mode",{count:"exact"})
      .in("status",["paid","packed","shipped","delivered","refunded"])
      .or("payment_mode.is.null,payment_mode.neq.sandbox")
      .gte("created_at",since).lt("created_at",windowEnd).order("created_at").order("id").range(from,to));
    // order_items does not have a product_id column. Read real variant FK;
    // separate paginated reads avoid nested-row truncation and false zeroes.
    type Line={id:string;order_id:string;product_title:string;quantity:number;unit_price_cents:number;product_variants:{product_id:string}|null};
    const linesByOrder=new Map<string,Array<{product_id:string|null;product_title:string;quantity:number;unit_price_cents:number}>>();
    let totalLines=0;
    const seenLineIds=new Set<string>();
    for(let i=0;i<orders.length;i+=100){
      const ids=orders.slice(i,i+100).map(o=>o.id);
      const lines=await completePages<Line>("order_items",10000-totalLines,(from,to)=>supabaseAdmin.from("order_items")
        .select("id,order_id,product_title,quantity,unit_price_cents,product_variants!order_items_variant_id_fkey(product_id)",{count:"exact"})
        .in("order_id",ids).order("id").range(from,to) as unknown as PromiseLike<StoreAnalyticsPageResult<Line>>);
      totalLines+=lines.length;if(totalLines>10000)throw new Error("STORE_BRAIN_SOURCE_LIMIT:order_items");
      for(const l of lines){
        if(!ids.includes(l.order_id)||seenLineIds.has(l.id.toLowerCase()))throw new Error("STORE_BRAIN_SOURCE_SCOPE:order_items");
        seenLineIds.add(l.id.toLowerCase());
        const group=linesByOrder.get(l.order_id)??[];
        group.push({product_id:l.product_variants?.product_id??null,product_title:l.product_title,quantity:l.quantity,unit_price_cents:l.unit_price_cents});
        linesByOrder.set(l.order_id,group);
      }
    }
    const completePaidOrders=orders.map(o=>({...o,order_items:linesByOrder.get(o.id)??[]}));
    const ordersWithoutLines=completePaidOrders.filter(o=>(o.payment_mode==="live"||o.payment_mode==="free")&&o.order_items.length===0).length;
    const productLineEvidence=summarizeProductLineValues(completePaidOrders);
    const productIds=productLineEvidence.productIds;
    // Bounded product lookup in chunks; no nominal cross-currency ranking.
    for(let i=0;i<productIds.length;i+=200){
      const ids=productIds.slice(i,i+200);
      const {data:prodRows,error:prodRowsError,count:prodRowsCount}=await supabaseAdmin.from("products").select("id, slug, title",{count:"exact"}).in("id",ids);
      for(const p of requireCompleteStoreBrainRows(prodRows,prodRowsError,ids.length+1,"product_titles",prodRowsCount)){
        if(!ids.includes(p.id))throw new Error("STORE_BRAIN_SOURCE_SCOPE:product_titles");
        for(const entry of productLineEvidence.rows)if(entry.id===p.id){entry.slug=p.slug??null;entry.title=p.title??entry.title;}
      }
    }
    const topProducts=productLineEvidence.rows.slice(0,10);
    const productLineHealth={basis:productLineEvidence.basis,unknownModeOrders:productLineEvidence.unknownModeOrders,invalidLineCount:productLineEvidence.invalidLineCount,unknownCurrencyOrders:productLineEvidence.unknownCurrencyOrders,unresolvedProductLines:productLineEvidence.unresolvedProductLines,ordersWithoutLines};

    // Active products with no recorded paid-order line (not a proof of zero total sales).
    const completeActiveProducts=await completePages("active_products",5000,(from,to)=>supabaseAdmin.from("products")
      .select("id,slug,title,price_cents",{count:"exact"}).eq("is_active",true)
      .is("archived_at",null).is("draft_of",null).order("id").range(from,to));
    const soldIds = new Set(productIds);
    const lowPerformers = completeActiveProducts
      .filter((p: any) => !soldIds.has(p.id))
      .slice(0, 5)
      .map((p: any) => ({
        id: p.id,
        slug: p.slug ?? null,
        title: p.title,
        priceCents: p.price_cents ?? null,
      }));

    // --- Wishlist demand ---------------------------------------------------
    const completeWishlist=await completePages("wishlists",5000,(from,to)=>supabaseAdmin.from("wishlists")
      .select("id,product_id,products:product_id(title,slug)",{count:"exact"})
      .gte("created_at",since).lt("created_at",windowEnd).order("created_at").order("id").range(from,to));
    const wlAgg = new Map<string, WishlistDemand>();
    for (const w of completeWishlist as any[]) {
      if (!w.product_id) continue;
      const cur = wlAgg.get(w.product_id) ?? {
        id: w.product_id,
        slug: w.products?.slug ?? null,
        title: w.products?.title ?? "Untitled",
        saves: 0,
      };
      cur.saves += 1;
      wlAgg.set(w.product_id, cur);
    }
    const wishlistDemand = [...wlAgg.values()].sort((a, b) => b.saves - a.saves).slice(0, 5);

    // --- Feed / catalog issues --------------------------------------------
    let feedSkipped: Array<{ slug: string | null; title: string | null; reason: string }> = [];
    let feedIncluded = 0;
    let feedAvailable = false;
    try {
      const feed = await loadFeedItems();
      feedAvailable = !feed.error;
      feedIncluded = feedAvailable ? feed.items.length : 0;
      feedSkipped = feedAvailable ? feed.skipped.slice(0, 8).map((s) => ({
        slug: s.slug,
        title: s.title,
        reason: s.reason,
      })) : [];
    } catch {
      // feed loader is best-effort here
    }

    // --- Verified product review intelligence -----------------------------
    let reviewIntelligence: {
      visibleReviewCount: number;
      averageRating: number | null;
      reviewedProductCount: number;
      fulfilledOrdersInWindow: number;
      basis: "recorded_visible_product_reviews";
    } | undefined;
    try {
      const { data: revRows, error: revErr } = await (supabaseAdmin as any)
        .from("reviews")
        .select("id, product_id, rating, status")
        .limit(2000);
      if (!revErr && Array.isArray(revRows)) {
        const visible = revRows.filter((r: any) => !r.status || r.status === "visible");
        const count = visible.length;
        const avg =
          count > 0
            ? Math.round((visible.reduce((acc: number, r: any) => acc + (Number(r.rating) || 0), 0) / count) * 100) / 100
            : null;
        const reviewedProductCount = new Set(visible.map((r: any) => r.product_id).filter(Boolean)).size;
        reviewIntelligence = {
          visibleReviewCount: count,
          averageRating: avg,
          reviewedProductCount,
          fulfilledOrdersInWindow: orders.length,
          basis: "recorded_visible_product_reviews",
        };
      }
    } catch {
      /* best-effort review intelligence */
    }

    // --- Sparsity heuristic -----------------------------------------------
    const dataIsLimited = views < 50 && checkoutStarts < 5 && paidOrders < 3 && addToCart < 10;

    // Only evidence-backed draft actions. Never fabricate uplift estimates,
    // default campaigns or channel-provider synchronization receipts.
    const experiments: Experiment[] = buildStoreBrainDrafts({
      windowStart: since,
      windowEnd,
      views,
      addToCart,
      checkoutStarts,
      paidOrders,
      topWishlisted: wishlistDemand[0] ?? null,
      feedSkippedSample: feedSkipped.length,
      feedAvailable,
    });

    return brainInsightsSchema.parse({
      generatedAt: now.toISOString(),
      evidence_basis:"bounded_complete_count_reads_not_atomic_snapshot" as const,
      finance,
      windowDays: 7,
      weeksAgo,
      windowStart: since,
      windowEnd,
      dataIsLimited,
      kpi,
      revenueDeltaPct,
      eventMoney,
      productLineHealth,
      viewEvidence:{basis:"recorded_non_preview_non_sandbox_events_including_unclassified" as const,unclassifiedViewEvents},
      topProducts,
      lowPerformers,
      wishlistDemand,
      ...(reviewIntelligence ? { reviewIntelligence } : {}),
      feed: { included: feedIncluded, skipped: feedSkipped, available: feedAvailable, basis: "local_generated_not_provider_accepted" as const },
      experiments: experiments.slice(0, 3),
      dataSources: [
        "store_events",
        "analytics_events",
        "orders",
        "order_items",
        "products",
        "wishlists",
        "reviews",
        "store_feed.loadFeedItems",
      ],
    });
}
