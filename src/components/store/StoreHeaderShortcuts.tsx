import { Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Package, Library, Heart, ShoppingBag } from "lucide-react";
import { listWishlist } from "@/lib/store.functions";
import {
  getMyWaitingPaymentOrdersCount,
  markMyWaitingPaymentOrdersSeen,
} from "@/lib/orders.functions";
import { useMerchantStoreShortcut } from "@/hooks/use-merchant-store-shortcut";

export type StoreHeaderShortcutsProps = {
  userSignedIn: boolean;
  cartCount: number;
  cartOpen: boolean;
  onOpenCart: () => void;
  /** Preview-mode data must never be mixed into real customer wishlist counts. */
  preview?: boolean;
  showFlyTarget?: boolean;
  enableMerchantLookup?: boolean;
  merchantMode?: boolean;
  merchantOrderCount?: number | null;
};

const linkClass =
  "flex min-h-12 min-w-0 flex-col items-center justify-center gap-1 rounded-xl border border-border bg-card/70 px-1.5 py-2 text-mist transition-colors hover:border-gold/50 hover:text-pearl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold";

function OrderShortcut({
  merchantMode = false,
  count = null,
  customerWaitingCount = null,
  onCustomerOrdersClick,
}: {
  merchantMode?: boolean;
  count?: number | null;
  customerWaitingCount?: number | null;
  onCustomerOrdersClick?: () => void;
}) {
  const merchantBadge =
    merchantMode && typeof count === "number" && Number.isSafeInteger(count) && count > 0
      ? count
      : null;
  const customerBadge =
    !merchantMode &&
    typeof customerWaitingCount === "number" &&
    Number.isSafeInteger(customerWaitingCount) &&
    customerWaitingCount > 0
      ? customerWaitingCount
      : null;
  const visibleCount = merchantMode ? merchantBadge : customerBadge;
  const ariaLabel = merchantMode
    ? visibleCount === null
      ? "Manage customer orders"
      : `Manage customer orders, ${visibleCount} need attention`
    : visibleCount === null
      ? "My orders"
      : `My orders, ${visibleCount} waiting payment`;
  return (
    <Link
      to={merchantMode ? "/admin/orders" : "/orders"}
      onClick={() => {
        if (!merchantMode && onCustomerOrdersClick) onCustomerOrdersClick();
      }}
      title={
        merchantMode
          ? "Manage customer orders"
          : visibleCount !== null
            ? `${visibleCount} unpaid ${visibleCount === 1 ? "order" : "orders"} waiting payment`
            : "View receipts and order progress"
      }
      aria-label={ariaLabel}
      className={linkClass}
    >
      <span className="relative">
        <Package className="h-[18px] w-[18px]" aria-hidden="true" />
        {visibleCount !== null && (
          <span
            aria-hidden="true"
            data-testid={merchantMode ? "merchant-orders-badge" : "customer-waiting-orders-badge"}
            className="absolute -right-3 -top-2 grid min-h-4 min-w-4 place-items-center rounded-full bg-amber-400 px-0.5 text-[9px] font-bold text-black"
          >
            {visibleCount > 99 ? "99+" : visibleCount}
          </span>
        )}
      </span>
      <span className="text-[11px] font-semibold">Orders</span>
    </Link>
  );
}

function MerchantAwareOrderShortcut({
  customerWaitingCount,
  onCustomerOrdersClick,
}: {
  customerWaitingCount: number | null;
  onCustomerOrdersClick: () => void;
}) {
  const { merchantMode, count } = useMerchantStoreShortcut();
  return (
    <OrderShortcut
      merchantMode={merchantMode}
      count={count}
      customerWaitingCount={customerWaitingCount}
      onCustomerOrdersClick={onCustomerOrdersClick}
    />
  );
}

export function StoreHeaderShortcuts({
  userSignedIn,
  cartCount,
  cartOpen,
  onOpenCart,
  preview = false,
  showFlyTarget = false,
  enableMerchantLookup = false,
  merchantMode = false,
  merchantOrderCount = null,
}: StoreHeaderShortcutsProps) {
  const qc = useQueryClient();
  const list = useServerFn(listWishlist);
  const fetchWaitingCount = useServerFn(getMyWaitingPaymentOrdersCount);
  const markWaitingSeen = useServerFn(markMyWaitingPaymentOrdersSeen);
  const wishlist = useQuery({
    queryKey: ["wishlist"],
    queryFn: () => list(),
    staleTime: 30_000,
    enabled: userSignedIn && !preview,
    retry: 1,
  });
  const waitingOrders = useQuery({
    queryKey: ["customer-waiting-orders-count"],
    queryFn: () => fetchWaitingCount(),
    staleTime: 30_000,
    enabled: userSignedIn && !preview && !merchantMode,
    retry: 0,
  });
  const customerWaitingCount =
    !preview && typeof waitingOrders.data?.count === "number" ? waitingOrders.data.count : null;
  const handleCustomerOrdersClick = () => {
    if (!userSignedIn || preview) return;
    if ((customerWaitingCount ?? 0) > 0) {
      qc.setQueryData(["customer-waiting-orders-count"], { count: 0 });
      void markWaitingSeen().catch(() => {});
    }
  };
  const saved = !preview && Array.isArray(wishlist.data) ? wishlist.data.length : null;
  return (
    <nav
      aria-label="Your store shortcuts"
      className="grid w-full grid-cols-4 gap-2 lg:w-auto lg:min-w-[326px]"
    >
      {enableMerchantLookup && userSignedIn && !preview ? (
        <MerchantAwareOrderShortcut
          customerWaitingCount={customerWaitingCount}
          onCustomerOrdersClick={handleCustomerOrdersClick}
        />
      ) : (
        <OrderShortcut
          merchantMode={userSignedIn && !preview && merchantMode}
          count={merchantOrderCount}
          customerWaitingCount={userSignedIn && !preview ? customerWaitingCount : null}
          onCustomerOrdersClick={handleCustomerOrdersClick}
        />
      )}
      <Link
        to="/library"
        title={
          userSignedIn ? "Open owned digital downloads" : "Sign in to access your digital library"
        }
        aria-label="My library"
        className={linkClass}
      >
        <Library className="h-[18px] w-[18px]" aria-hidden="true" />
        <span className="text-[11px] font-semibold">Library</span>
      </Link>
      <Link
        to="/wishlist"
        title="Open your saved products"
        aria-label={
          saved == null ? "Wishlist" : `Wishlist, ${saved} saved ${saved === 1 ? "item" : "items"}`
        }
        className={linkClass}
      >
        <span className="relative">
          <Heart className="h-[18px] w-[18px]" aria-hidden="true" />
          {saved != null && saved > 0 && (
            <span
              aria-hidden="true"
              className="absolute -right-3 -top-2 grid min-h-4 min-w-4 place-items-center rounded-full bg-amber-400 px-0.5 text-[9px] font-bold text-black"
            >
              {saved > 99 ? "99+" : saved}
            </span>
          )}
        </span>
        <span className="text-[11px] font-semibold">Wishlist</span>
      </Link>
      <button
        type="button"
        onClick={onOpenCart}
        aria-controls="store-cart-drawer"
        aria-haspopup="dialog"
        aria-expanded={cartOpen}
        {...(showFlyTarget ? { "data-cart-fly-target": "" } : {})}
        title={cartCount > 0 ? `Review your bag, ${cartCount} items` : "Open your shopping bag"}
        aria-label={cartCount > 0 ? `Cart, ${cartCount} items` : "Open cart"}
        className={linkClass + " relative"}
      >
        <span className="relative">
          <ShoppingBag className="h-[18px] w-[18px]" aria-hidden="true" />
          {cartCount > 0 && (
            <span
              aria-hidden="true"
              className="absolute -right-3 -top-2 grid min-h-4 min-w-4 place-items-center rounded-full bg-amber-400 px-0.5 text-[9px] font-bold text-black"
            >
              {cartCount > 99 ? "99+" : cartCount}
            </span>
          )}
        </span>
        <span className="text-[11px] font-semibold">Cart</span>
      </button>
    </nav>
  );
}
