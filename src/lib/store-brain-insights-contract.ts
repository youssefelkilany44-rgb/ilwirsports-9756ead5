import {z} from "zod";
import {brainFinanceSchema} from "./store-brain-finance";
const count=z.number().int().safe().nonnegative();
const money=count.nullable();
const ratio=z.number().finite().nullable();
const stamp=z.string().datetime({offset:true});
const currency=z.string().regex(/^[A-Z]{3}$/);
const named={id:z.string().min(1),slug:z.string().nullable(),title:z.string()};
const draft=z.object({title:z.string(),reason:z.string(),expectedImpact:z.string(),risk:z.enum(["low","medium","high"]),featureFlagKey:z.string(),evidence:z.object({source:z.string(),windowStart:stamp,windowEnd:stamp,observation:z.string()}).strict(),proposedAction:z.string(),measurement:z.string(),rollbackPlan:z.string(),approvalState:z.literal("draft")}).strict();
export const brainInsightsInput=z.object({weeks_ago:z.number().int().min(0).max(3).default(0)}).strict();
export const brainInsightsSchema=z.object({
 generatedAt:stamp,evidence_basis:z.literal("bounded_complete_count_reads_not_atomic_snapshot"),
 finance:z.union([brainFinanceSchema,z.object({state:z.literal("unavailable"),reason:z.literal("Verified merchandise finance unavailable")}).strict()]),
 windowDays:z.literal(7),weeksAgo:z.number().int().min(0).max(3),windowStart:stamp,windowEnd:stamp,dataIsLimited:z.boolean(),
 kpi:z.object({views:count,addToCart:count,checkoutStarts:count,paidOrders:count,revenueCents:money,currency:currency.nullable(),aovCents:money,conversionRate:ratio,cartConversion:ratio}).strict(),
 revenueDeltaPct:ratio,
 eventMoney:z.object({rows:z.array(z.object({currency,eventCount:count,previousEventCount:count,invalidEvents:count,previousInvalidEvents:count,valueCents:money,previousValueCents:money,aovCents:money,deltaPct:ratio}).strict()),checkoutStarts:count,paidOrders:count,unknownCurrencyEvents:count,invalidValueEvents:count,previousUnknownCurrencyEvents:count,previousInvalidValueEvents:count,excludedUnknownMode:count,previousExcludedUnknownMode:count,basis:z.literal("recorded_live_payment_events_not_capture")}).strict(),
 productLineHealth:z.object({basis:z.literal("recorded_order_creation_cohort_gross_lines_not_net_revenue"),unknownModeOrders:count,invalidLineCount:count,unknownCurrencyOrders:count,unresolvedProductLines:count,ordersWithoutLines:count}).strict(),
 viewEvidence:z.object({basis:z.literal("recorded_non_preview_non_sandbox_events_including_unclassified"),unclassifiedViewEvents:count}).strict(),
 topProducts:z.array(z.object({...named,key:z.string(),kind:z.enum(["paid","free"]),currency:currency.nullable(),units:count,revenueCents:money,invalidLines:count}).strict()).max(10),
 lowPerformers:z.array(z.object({...named,priceCents:money}).strict()).max(5),
 wishlistDemand:z.array(z.object({...named,saves:count}).strict()).max(5),
 reviewIntelligence:z.object({visibleReviewCount:count,averageRating:ratio,reviewedProductCount:count,fulfilledOrdersInWindow:count,basis:z.literal("recorded_visible_product_reviews")}).strict().optional(),
 feed:z.object({included:count,skipped:z.array(z.object({slug:z.string().nullable(),title:z.string().nullable(),reason:z.string()}).strict()).max(8),available:z.boolean(),basis:z.literal("local_generated_not_provider_accepted")}).strict(),
 experiments:z.array(draft).max(3),dataSources:z.array(z.string()).max(10)
}).strict();
export type BrainInsightsReport=z.infer<typeof brainInsightsSchema>;
