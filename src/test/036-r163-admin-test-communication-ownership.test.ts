import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/** Security regression on external paid/test communication trust boundary.
 * No real email/push/call provider is invoked by these tests.
 */
const push = readFileSync(resolve(process.cwd(),"src/lib/deep-link-test.functions.ts"),"utf8");
const calls = readFileSync(resolve(process.cwd(),"src/lib/bland-calls.functions.ts"),"utf8");
const ui = readFileSync(resolve(process.cwd(),"src/routes/admin.ai-calls.tsx"),"utf8");
const wishlist = readFileSync(resolve(process.cwd(),"src/lib/admin/wishlist-alert-preview.functions.ts"),"utf8");
const wishlistUi = readFileSync(resolve(process.cwd(),"src/routes/admin.wishlist-alerts-preview.tsx"),"utf8");

describe("Spec036 security: admin test communications",()=>{
  it("test push verifies token ownership before creating campaigns or dispatching",()=>{
    const handler=push.slice(push.indexOf("export const sendDeepLinkTestPush"));
    expect(handler).toContain('.from("fcm_tokens").select("id")');
    expect(handler).toContain('.eq("user_id", context.userId).eq("token", data.token).maybeSingle()');
    expect(handler).toContain("test_push_requires_own_registered_device");
    expect(handler.indexOf("test_push_requires_own_registered_device")).toBeLessThan(handler.indexOf('.from("push_campaigns")'));
    expect(handler.indexOf("test_push_requires_own_registered_device")).toBeLessThan(handler.indexOf("sendFcmMessage"));
    expect(handler).toContain("await assertAdmin(context.supabase");
  });
  it("test calls only use a currently verified self profile phone before paid request or insertion",()=>{
    const handler=calls.slice(calls.indexOf("export const placeAdminTestCall"));
    expect(handler).toContain('.from("profiles").select("phone,phone_verified_at")');
    expect(handler).toContain('.eq("id", context.userId).maybeSingle()');
    expect(handler).toContain("!self?.phone_verified_at");
    expect(handler).toContain("trustedPhone.e164 !== normalized.e164");
    expect(handler.indexOf("test_call_requires_own_verified_phone")).toBeLessThan(handler.indexOf('.from("admin_test_calls")'));
    expect(handler.indexOf("test_call_requires_own_verified_phone")).toBeLessThan(handler.indexOf("await callBland"));
    expect(handler).toContain("Test-call cap reached (5 / 24h)");
  });
  it("sample wishlist email refuses any destination other than the current verified admin inbox",()=>{
    const handler=wishlist.slice(wishlist.indexOf("export const sendWishlistAlertPreview"));
    expect(handler).toContain("await assertAdmin(userId)");
    expect(handler).toContain("context.supabase.auth.getUser()");
    expect(handler).toContain("verifiedSelf.id !== userId");
    expect(handler).toContain("!verifiedSelf.email_confirmed_at");
    expect(handler).toContain("verifiedSelf.email.trim().toLowerCase() !== data.recipientEmail.trim().toLowerCase()");
    expect(handler.indexOf("wishlist_test_email_requires_verified_admin_inbox")).toBeLessThan(handler.indexOf("await sendTransactionalEmailServer"));
    expect(wishlistUi).toContain("Your verified admin email (test resend)");
    expect(wishlistUi).toContain("readOnly");
  });
  it("test call UI makes the verified phone read-only rather than inviting arbitrary targets",()=>{
    expect(ui).toContain("Your verified profile phone (E.164)");
    expect(ui).toContain("value={phone} readOnly");
  });
});
