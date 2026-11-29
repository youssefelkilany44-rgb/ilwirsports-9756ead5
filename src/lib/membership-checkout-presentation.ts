export type MembershipPaymentPresentation = "ready" | "checking" | "paused" | "unavailable";
export function membershipPaymentPresentation(input: {available: boolean; checking: boolean; paused: boolean; error: boolean}): MembershipPaymentPresentation {
  if (input.checking) return "checking";
  if (input.error) return "unavailable";
  if (input.paused) return "paused";
  return input.available ? "ready" : "unavailable";
}
export const membershipPaymentLabel: Record<Exclude<MembershipPaymentPresentation,"ready">,string> = {
  checking: "Checking payment options...",
  paused: "Checkout is paused",
  unavailable: "Checkout unavailable",
};
export function membershipPlanButtonLabel(input:{isCurrent:boolean;payment:MembershipPaymentPresentation;redirecting:boolean;actionLabel:string}):string {
  if(input.isCurrent) return "Current plan";
  if(input.redirecting) return "Redirecting...";
  if(input.payment!=="ready") return membershipPaymentLabel[input.payment];
  return input.actionLabel;
}
export function membershipPreviewLabel(isCurrent:boolean, label:string):string {
  return (isCurrent?"Your plan":"Preview")+" · "+label;
}
