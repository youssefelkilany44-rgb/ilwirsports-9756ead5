import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Cart } from "@/components/store/Cart";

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
        className="w-full overflow-y-auto p-0 sm:max-w-md transition-transform duration-300 ease-[cubic-bezier(0.2,0.8,0.2,1)]"
      >
        <SheetHeader className="border-b border-border px-5 py-4 text-left">
          <SheetTitle className="font-display text-xl text-foreground">Your bag</SheetTitle>
        </SheetHeader>
        <div className="p-4">
          <Cart source={source} mode={mode} />
        </div>
      </SheetContent>
    </Sheet>
  );
}
