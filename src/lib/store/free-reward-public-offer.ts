import {z} from "zod";

export const publicFreeRewardOfferSchema=z.object({
 percent:z.union([z.literal(5),z.literal(10)]),
 expiry_days:z.number().int().min(1).max(90),
}).strict();
export type PublicFreeRewardOffer=z.infer<typeof publicFreeRewardOfferSchema>;
