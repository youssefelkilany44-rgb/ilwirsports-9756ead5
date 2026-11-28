export const HITPAY_METHOD_LABELS:Readonly<Record<string,string>>=Object.freeze({
 card:"Card",fpx:"FPX online banking",duitnow:"DuitNow",touch_n_go:"Touch 'n Go",grabpay_direct:"GrabPay",shopee_pay:"ShopeePay",paynow_online:"PayNow",wechat:"WeChat Pay",alipay:"Alipay",promptpay:"PromptPay",truemoney:"TrueMoney",vietqr:"VietQR",qris:"QRIS",upi:"UPI",gcash:"GCash",
});
export function knownHitPayMethod(value:unknown):value is string {
 return typeof value==="string"&&Object.prototype.hasOwnProperty.call(HITPAY_METHOD_LABELS,value);
}
export function paymentInstrumentPresentation(provider:unknown,method:unknown){
 if(provider==="hitpay")return {provider:"HitPay",instrument:knownHitPayMethod(method)?HITPAY_METHOD_LABELS[method]:"Instrument not verified"};
 if(provider==="duitnow")return {provider:"Manual DuitNow",instrument:"DuitNow receipt workflow; instrument not verified"};
 if(provider==="whatsapp")return {provider:"WhatsApp-assisted",instrument:"Underlying payment method not verified"};
 if(provider==="manual")return {provider:"Manual payment",instrument:"Underlying payment method not verified"};
 return {provider:"Recorded payment provider",instrument:"Instrument not verified"};
}
