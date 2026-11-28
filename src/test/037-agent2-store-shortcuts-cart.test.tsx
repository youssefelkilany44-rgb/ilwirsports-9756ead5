vi.mock("@/hooks/use-merchant-store-shortcut",()=>({useMerchantStoreShortcut:()=>({merchantMode:false,count:null})}));
import "@testing-library/jest-dom/vitest";
import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const mocks=vi.hoisted(()=>({ wishlist: vi.fn() }));
vi.mock("@tanstack/react-router",()=>({
  Link: ({ to, children, ...rest }:any)=><a href={String(to)} {...rest}>{children}</a>,
}));
vi.mock("@tanstack/react-start",()=>({useServerFn:()=>mocks.wishlist}));
vi.mock("@tanstack/react-query",()=>({
  useQuery: (args:any)=>({data: args.enabled?[{id:"one"},{id:"two"}]:undefined}),
}));
vi.mock("@/lib/store.functions",()=>({listWishlist:vi.fn()}));

import { StoreHeaderShortcuts } from "@/components/store/StoreHeaderShortcuts";
const source=(file:string)=>readFileSync(join(process.cwd(),file),"utf8");
afterEach(cleanup);

describe("Spec037 A20 + A25 store shortcuts and bag hierarchy",()=>{
 it("offers four labelled 44px+ touch targets and actual destinations",()=>{
   const open=vi.fn();
   render(<StoreHeaderShortcuts userSignedIn cartCount={2} cartOpen={false} onOpenCart={open} />);
   expect(screen.getByRole("navigation",{name:"Your store shortcuts"})).toBeInTheDocument();
   for(const [label,path] of [["My orders","/orders"],["My library","/library"],["Wishlist, 2 saved items","/wishlist"]]){
      const link=screen.getByRole("link",{name:label});
      expect(link.getAttribute("href")).toBe(path);
      expect(link.className).toContain("min-h-12");
   }
   const cart=screen.getByRole("button",{name:"Cart, 2 items"});
   expect(cart.getAttribute("aria-haspopup")).toBe("dialog");
   expect(cart.getAttribute("aria-expanded")).toBe("false");
   expect(cart.getAttribute("aria-controls")).toBe("store-cart-drawer");
   fireEvent.click(cart);
   expect(open).toHaveBeenCalledTimes(1);
 });
 it("renders guest-friendly named destinations without invented wishlist counts",()=>{
   render(<StoreHeaderShortcuts userSignedIn={false} cartCount={0} cartOpen={true} onOpenCart={()=>{}} />);
   expect(screen.getByRole("link",{name:"My library"}).getAttribute("href")).toBe("/library");
   expect(screen.getByRole("link",{name:"Wishlist"}).getAttribute("href")).toBe("/wishlist");
   expect(screen.getByRole("button",{name:"Open cart"}).getAttribute("aria-expanded")).toBe("true");
 });
 it("does not leak signed-in wishlist count into preview",()=>{
   render(<StoreHeaderShortcuts userSignedIn preview cartCount={0} cartOpen={false} onOpenCart={()=>{}} />);
   expect(screen.getByRole("link",{name:"Wishlist"})).toBeInTheDocument();
   expect(screen.queryByRole("link",{name:/2 saved items/i})).toBeNull();
 });
 it("the drawer owns the only heading and cart consumes the canonical cache",()=>{
   const drawer=source("src/components/store/CartDrawer.tsx");
   const cart=source("src/components/store/Cart.tsx");
   expect(drawer).toContain("<SheetTitle");
   expect(drawer).toContain("<Cart source={source} mode={mode} embedded");
   expect(drawer).toContain("max-h-[100dvh]");
   expect(drawer).toContain("min-h-0 flex-1 overflow-y-auto");
   expect(cart).toContain("!embedded && (");
   expect(cart).toContain('source === "live" ? ["cart"] : ["preview-cart"]');
   expect(cart).toContain('refetchOnMount: "always"');
 });
});
