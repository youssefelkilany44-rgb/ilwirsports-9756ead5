import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { Cart } from "@/components/store/Cart";

/** A25: the drawer owns the only bag title and the only close control.
 * Cart reuses the same canonical cart query as /cart and /checkout; no
 * separate drawer-state store or totals are calculated in this shell.
 */
export function CartDrawer({
  open,
  onOpenChange,
  source,
  mode,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  source: "live" | "preview";
  mode: "real" | "sandbox";
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        id="store-cart-drawer"
        data-testid="cart-drawer"
        className="flex h-[100dvh] max-h-[100dvh] w-full min-w-0 flex-col gap-0 overflow-hidden border-l border-border bg-background p-0 shadow-xl motion-reduce:animate-none sm:max-w-md"
      >
        <SheetHeader className="shrink-0 border-b border-border bg-background px-5 py-4 pr-16 text-left">
          <SheetTitle className="font-display text-xl text-foreground">Your bag</SheetTitle>
          <SheetDescription className="text-xs text-muted-foreground">
            Review items, shipping and the server-confirmed quote before checkout.
          </SheetDescription>
        </SheetHeader>
        <div
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
          role="region"
          aria-label="Bag items and checkout details"
        >
          <Cart source={source} mode={mode} embedded />
        </div>
      </SheetContent>
    </Sheet>
  );
}
