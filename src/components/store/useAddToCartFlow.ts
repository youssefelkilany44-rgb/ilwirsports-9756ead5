import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { authBoot } from "@/lib/auth-boot";
import { createFreeClaimScopedFetch } from "@/lib/store/free-claim-scoped-fetch";
import { prepareFreeClaimAttempt, type FreeClaimAttempt } from "@/lib/store/free-claim-attempt";
import { useMutation, type QueryClient } from "@tanstack/react-query";
import type { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { addToCart } from "@/lib/cart.functions";
import { supabase } from "@/integrations/supabase/client";
import { track } from "@/lib/analytics";
import { trackAddToCart } from "@/lib/commerce-events";
import { catalogVariantItemId } from "@/lib/store-catalog-event-id";
import { addPreviewCartItem } from "@/lib/store-preview.functions";
import { saveGuestPersonalizationDraft } from "@/lib/guest-personalization-draft";
import type { CommerceLineRequest } from "@/lib/commerce-line-request";
import type { StorefrontMode, StorefrontSource } from "./types";
import { addToCartErrorMessage } from "./shopper-error-message";

export { addToCartErrorMessage };

// The browser invalidates pending claim work before DOM removal; SSR has no layout work.
const useClaimLifetimeEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

type NavigateFn = ReturnType<typeof useNavigate>;

export type AddToCartFlowInput = {
  source: StorefrontSource;
  mode: StorefrontMode;
  user: unknown;
  navigate: NavigateFn;
  qc: QueryClient;
};

export type AddVariantInput = {
  variantId: string;
  slug: string;
  quantity?: number;
  fromRect?: DOMRect | null;
  imageUrl?: string | null;
  placement: "grid" | "pdp" | "power_up_rail";
  productId?: string | null;
  itemName?: string;
  price?: number;
  currency?: string;
  customization?: CommerceLineRequest["customization"];
};

type AddVariantResult =
  | { status: "added"; variantId: string }
  | { status: "guest"; variantId: string }
  | { status: "failed"; variantId: string };

export type ClaimFreeInput = {
  productId: string;
  variantId: string;
  slug: string;
  itemName?: string;
  /** Guest email; ignored for a signed-in caller (the server resolves the user). */
  email?: string | null;
  /** Required for a free physical line; omitted for a free digital line. */
  shipping?: Record<string, string> | null;
};

export type ClaimFreeResult =
  | { status: "claimed"; orderId: string }
  | { status: "failed"; message: string };

function animateFlyToCart(from: DOMRect, imageUrl: string) {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

  const target = (
    document.querySelector("[data-cart-fly-target]") ??
    document.querySelector('[data-tab-accent="store"]')
  )?.getBoundingClientRect();
  const x0 = from.left + from.width / 2;
  const y0 = from.top + from.height / 2;
  const x1 = target ? target.left + target.width / 2 : window.innerWidth - 44;
  const y1 = target ? target.top + target.height / 2 : window.innerHeight - 44;
  const image = document.createElement("img");
  image.src = imageUrl;
  image.alt = "";
  image.setAttribute("aria-hidden", "true");
  image.style.position = "fixed";
  image.style.left = "0";
  image.style.top = "0";
  image.style.width = "84px";
  image.style.height = "84px";
  image.style.marginLeft = "-42px";
  image.style.marginTop = "-42px";
  image.style.objectFit = "cover";
  image.style.borderRadius = "18px";
  image.style.pointerEvents = "none";
  image.style.zIndex = "100";
  document.body.appendChild(image);

  if (typeof image.animate !== "function") {
    image.remove();
    return;
  }

  const animation = image.animate(
    [
      {
        transform: `translate3d(${x0}px, ${y0}px, 0) scale(1) rotateY(0deg) rotate(0deg)`,
        opacity: 0.95,
      },
      {
        transform: `translate3d(${x0 + (x1 - x0) * 0.5}px, ${y0 + (y1 - y0) * 0.5 - 90}px, 0) scale(0.66) rotateY(40deg) rotate(6deg)`,
        opacity: 0.92,
      },
      {
        transform: `translate3d(${x1}px, ${y1}px, 0) scale(0.16) rotateY(8deg) rotate(-8deg)`,
        opacity: 0,
      },
    ],
    { duration: 820, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
  );
  animation.addEventListener("finish", () => image.remove(), { once: true });
  animation.addEventListener("cancel", () => image.remove(), { once: true });
}

export function useAddToCartFlow({ source, mode, user, navigate, qc }: AddToCartFlowInput) {
  const addPreview = useServerFn(addPreviewCartItem);
  const addLive = useServerFn(addToCart);
  const pendingRef = useRef(false);
  const claimAttemptRef = useRef<FreeClaimAttempt | null>(null);
  const claimRunRef = useRef<symbol | null>(null);
  const claimMountedRef = useRef(false);
  useClaimLifetimeEffect(() => {
    claimMountedRef.current = true;
    return () => {
      claimMountedRef.current = false;
      claimRunRef.current = null;
      claimAttemptRef.current = null;
    };
  }, []);
  const actorId =
    user && typeof user === "object" && "id" in user && typeof user.id === "string"
      ? user.id
      : null;
  const actorKey =
    source + ":" + mode + ":" + (actorId ?? "guest") + ":" + authBoot.getState().actorRevision;
  const claimActorRef = useRef({ key: actorKey, revision: 0 });
  const [claimProgress, setClaimProgress] = useState({
    revision: 0,
    pending: false,
  });
  if (claimActorRef.current.key !== actorKey) {
    claimActorRef.current = {
      key: actorKey,
      revision: claimActorRef.current.revision + 1,
    };
    claimAttemptRef.current = null;
    if (claimRunRef.current) {
      claimRunRef.current = null;
      pendingRef.current = false;
    }
  }
  const isClaimPending =
    claimProgress.revision === claimActorRef.current.revision && claimProgress.pending;
  const mutation = useMutation({
    mutationFn: ({ variantId, quantity, customization }: Pick<AddVariantInput, "variantId" | "quantity" | "customization">) => {
      if (source === "preview" || mode === "sandbox") {
        return addPreview({ data: { variant_id: variantId, quantity: quantity ?? 1, customization } });
      }
      return addLive({ data: { variant_id: variantId, quantity: quantity ?? 1, customization } });
    },
  });

  const addVariant = async ({
    variantId,
    slug,
    quantity = 1,
    fromRect,
    imageUrl,
    placement,
    productId = null,
    itemName,
    price,
    currency,
    customization,
  }: AddVariantInput): Promise<AddVariantResult | null> => {
    if (pendingRef.current) return null;

    if (source === "live" && mode === "real" && !user) {
      let draft: string | null = null;
      if (customization) {
        try {
          draft = saveGuestPersonalizationDraft({
            variant_id: variantId, slug, quantity, customization,
          }, window.sessionStorage);
        } catch { /* Restricted browser storage: keep the shopper on this PDP. */ }
        if (!draft) {
          toast.error("Your kit details could not be saved in this browser. Please try again.");
          return { status: "failed", variantId };
        }
      }
      navigate({
        to: "/checkout/guest" as any,
        search: { variant: variantId, qty: quantity, slug, ...(draft ? { draft } : {}) } as any,
      });
      return { status: "guest", variantId };
    }

    pendingRef.current = true;
    try {
      await mutation.mutateAsync({ variantId, quantity, customization });
      await qc.invalidateQueries({
        queryKey: [source === "preview" || mode === "sandbox" ? "preview-cart" : "cart"],
      });
      if (fromRect && imageUrl) animateFlyToCart(fromRect, imageUrl);
      // Universal, accessible confirmation. The fly animation is skipped under
      // reduced motion (and never runs for grid taps without a rect), so a
      // toast + a light haptic guarantee EVERY placement and every user gets
      // feedback that the item landed in the bag.
      try {
        navigator.vibrate?.(8);
      } catch {
        /* vibrate unsupported or blocked — non-fatal */
      }
      const cartHref =
        source === "preview" || mode === "sandbox" ? "/admin/store/preview/cart" : "/cart";
      toast.success(itemName ? `${itemName} added to bag` : "Added to bag", {
        action: { label: "View bag", onClick: () => navigate({ to: cartHref as any }) },
      });
      track("cart_add", {
        source,
        mode: mode === "sandbox" ? "preview" : "live",
        product_id: productId,
        variant_id: variantId,
        placement,
      });
      // Preview/sandbox actions are not real advertising conversions. Without
      // both catalog IDs, do not send a Meta AddToCart that cannot match a feed.
      const feedItemId = catalogVariantItemId(productId, variantId);
      if (source === "live" && mode === "real" && feedItemId) {
        trackAddToCart({
          item_id: feedItemId,
          item_name: itemName ?? productId ?? variantId,
          price: price ?? 0,
          quantity,
          currency: currency ?? "MYR",
        });
      }
      return { status: "added", variantId };
    } catch (error) {
      // Never fail silently. The cart server function refuses stock-short adds
      // with real shopper copy ("Only 2 left in stock."), and that refusal used
      // to propagate out of here as a rejected promise which every caller
      // discarded (`.catch(() => undefined)` on the grid, an unawaited `void` on
      // the PDP). The shopper tapped "+" and nothing happened at all.
      //
      // Surfacing it here — rather than at each call site — means every
      // placement is covered by one fix, and the typed `failed` result lets a
      // caller add its own affordance later without changing this contract.
      //
      // DEF-02 lapsed-session recovery: a truthy-but-dead identity skips the
      // guest branch above and dies inside the authenticated mutation. To the
      // shopper this is a rejection with no way forward. When there is
      // provably no live session, route back through sign-in (PDP return when
      // the placement carries a slug) instead of stranding them — re-auth
      // restores member pricing/cart, which a silent guest-checkout dump would
      // forfeit. A live session means a genuine refusal: keep shopper copy.
      if (source === "live" && mode === "real" && user) {
        try {
          const { data } = await supabase.auth.getSession();
          if (!data.session) {
            const returnTo =
              placement === "pdp" && slug ? `/product/${slug}` : null;
            if (returnTo) {
              navigate({
                to: "/login" as never,
                search: { redirect: returnTo } as never,
              } as never);
            } else {
              toast.error("Your session expired. Please sign in again.", {
                action: {
                  label: "Sign in",
                  onClick: () => navigate({ to: "/login" as never } as never),
                },
              });
            }
            return { status: "failed", variantId };
          }
        } catch {
          /* session probe failed — fall through to the generic error */
        }
      }
      toast.error(addToCartErrorMessage(error));
      return { status: "failed", variantId };
    } finally {
      pendingRef.current = false;
    }
  };

  // FR-D01/D02 — a free line bypasses the cart and the payment start entirely.
  // It calls the free-claim rail (which never reaches HitPay) and lands the
  // shopper on the SAME success screen a paid order uses. No `addToCart`, no
  // `startQuotedStorePayment`: those are the T031 negative controls.
  //
  // The rail is imported lazily so this hook stays free of a module-load
  // dependency on a server-fn module (the hook is unit-tested with a partial
  // `@tanstack/react-start` mock); the claim path is the only caller.
  const claimFree = async (input: ClaimFreeInput): Promise<ClaimFreeResult | null> => {
    if (pendingRef.current) return null;
    const auth = authBoot.getState();
    if (!auth.authConfirmed || (auth.user?.id ?? null) !== actorId) return null;
    const authRevision = auth.actorRevision;
    // A guest email is request data, not a new lifecycle that can abandon an uncertain claim.
    const owner = source + ":" + mode + ":" + (actorId ?? "guest") + ":" + authRevision;
    const prepared = prepareFreeClaimAttempt(claimAttemptRef.current, owner, input);
    if (prepared.state === "changed") {
      const message =
        "The previous claim is still awaiting confirmation. Restore its original details and retry, or check your receipt before changing this request.";
      toast.error(message);
      return { status: "failed", message };
    }
    claimAttemptRef.current = prepared.attempt;
    pendingRef.current = true;
    const run = Symbol("free-claim");
    const actorRevision = claimActorRef.current.revision;
    claimRunRef.current = run;
    setClaimProgress({ revision: actorRevision, pending: true });
    const currentActor = () => {
      const current = authBoot.getState();
      return (
        claimMountedRef.current &&
        claimActorRef.current.revision === actorRevision &&
        current.authConfirmed &&
        (current.user?.id ?? null) === actorId &&
        current.actorRevision === authRevision
      );
    };
    const currentRun = () => currentActor() && claimRunRef.current === run;
    try {
      const { claimFreeProduct, freeClaimErrorMessage, FREE_CLAIM_GENERIC_ERROR } =
        await import("@/lib/store/free-claim.functions");
      if (!currentRun()) return null;
      try {
        // The same uncertain attempt reuses its immutable original payload/key.
        // A returned receipt confirms success; no replayed/issued flag is inferred.
        const res = await claimFreeProduct({
          data: prepared.attempt.request,
          fetch: createFreeClaimScopedFetch(actorId, () => {
            if (!currentRun()) throw new Error("free_claim_scope_changed");
          }),
        });
        if (!currentRun()) return null;
        const orderId = (res as { order_id?: string } | null)?.order_id;
        if (!orderId) throw new Error(FREE_CLAIM_GENERIC_ERROR);
        claimAttemptRef.current = {
          ...prepared.attempt,
          confirmationPending: false,
        };
        const guestToken = (res as { guest_token?: string | null } | null)?.guest_token ?? null;
        const receipt = {
          to: "/checkout/success" as never,
          search: (guestToken
            ? { order_id: orderId, token: guestToken }
            : { order_id: orderId }) as never,
        };
        const openReceipt = async () => {
          if (!currentActor()) return;
          try {
            await navigate(receipt as never);
          } catch {
            // Navigation failure cannot turn a confirmed receipt into a failed claim.
            if (currentActor())
              toast.success("Your claim is confirmed.", {
                action: {
                  label: "Open receipt",
                  onClick: () => {
                    void openReceipt();
                  },
                },
              });
          }
        };
        await openReceipt();
        return currentActor() ? { status: "claimed", orderId } : null;
      } catch (error) {
        if (!currentRun()) return null;
        const safe = freeClaimErrorMessage(error);
        const uncertain = safe === FREE_CLAIM_GENERIC_ERROR;
        claimAttemptRef.current = uncertain
          ? { ...prepared.attempt, confirmationPending: true }
          : null;
        const message = uncertain
          ? "We have not confirmed this claim yet. Retry to check the same request."
          : safe;
        toast.error(message);
        return { status: "failed", message };
      }
    } catch {
      if (!currentRun()) return null;
      const message = prepared.attempt.confirmationPending
        ? "We have not confirmed this claim yet. Retry to check the same request."
        : "We could not open the claim service. Please retry.";
      toast.error(message);
      return { status: "failed", message };
    } finally {
      if (claimRunRef.current === run) {
        claimRunRef.current = null;
        pendingRef.current = false;
        setClaimProgress({ revision: actorRevision, pending: false });
      }
    }
  };

  return {
    addVariant,
    claimFree,
    isClaimPending,
    isPending: mutation.isPending || isClaimPending,
    error: mutation.error,
  };
}
