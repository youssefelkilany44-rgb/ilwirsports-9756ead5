import {describe,it,expect} from "vitest";
import {render,screen} from "@testing-library/react";
import {PaymentProviderBranding} from "@/components/store/PaymentProviderBranding";
import {existsSync} from "node:fs";
describe("R114 official payment branding",()=>{
 it("displays the enabled provider's Malaysian method logos and merchant-name explanation",()=>{
  render(<PaymentProviderBranding/>);
  for(const label of ["Visa","Mastercard","FPX","GrabPay","ShopeePay","Touch 'n Go eWallet"]){
   const src=screen.getByRole("img",{name:label}).getAttribute("src");
   expect(src?.startsWith("/payment-methods/")).toBe(true);
   expect(existsSync("public"+src)).toBe(true);
  }
  expect(screen.getByText(/Little Egypt Shop/)).toBeInTheDocument();
  expect(screen.getByRole("link",{name:"HitPay"})).toHaveAttribute("href","https://hitpayapp.com");
 });
});
