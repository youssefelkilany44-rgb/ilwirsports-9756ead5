const paymentBrands = [
  { file: "visa", name: "Visa" },
  { file: "mastercard", name: "Mastercard" },
  { file: "fpx", name: "FPX" },
  { file: "grabpay", name: "GrabPay" },
  { file: "shopeepay", name: "ShopeePay" },
  { file: "touchngo", name: "Touch 'n Go eWallet" },
] as const;

/** Official HitPay merchant kit, original unmodified SVG assets. */
export function PaymentProviderBranding() {
  return <section aria-label="Payment methods provided by HitPay" className="space-y-2 rounded-xl border border-border bg-card/50 p-3">
    <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
      {paymentBrands.map(({file,name})=><span key={file} className="flex h-9 min-w-0 items-center justify-center rounded-md bg-white px-1.5 py-1">
        <img src={"/payment-methods/"+file+".svg"} alt={name} className="max-h-7 w-full object-contain" width={70} height={28} decoding="async"/>
      </span>)}
    </div>
    <p className="text-[11px] leading-relaxed text-mist">Payment options are confirmed by <a href="https://hitpayapp.com" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">HitPay</a> at secure checkout. Our payment partner, Little Egypt Shop, may appear as the merchant name.</p>
  </section>;
}
