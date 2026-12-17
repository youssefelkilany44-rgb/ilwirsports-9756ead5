/**
 * HitPayEmbed drop-in protocol regression tests.
 *
 * Guards the self-driven iframe handshake (replaces the hitpay.js SDK, whose
 * clobberable window.onmessage + page-global inited flag produced the dead
 * "Secure checkout opened" panel at store checkout):
 *   - mounts its own iframe pointing at hitpay-iframe.html (sandbox + live)
 *   - on "loaded" from THAT iframe: shows the overlay and sends the SDK-protocol
 *     toggle message with defaultUrl + checkoutOptions.paymentRequest
 *   - "success" → onSuccess, "toggle" while visible → hide + onClose,
 *     "error" → onError + retry UI
 *   - messages from any other window are ignored (source-filtered)
 *   - unmount removes the iframe and restores body scroll
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import * as React from "react";
import { render, screen, cleanup, act } from "@testing-library/react";
import { HitPayEmbed } from "@/components/payments/HitPayEmbed";

afterEach(() => cleanup());

function embedIframe(): HTMLIFrameElement {
  const frames = Array.from(document.body.querySelectorAll("iframe"));
  const f = frames.find((el) => (el as HTMLIFrameElement).src.includes("hitpay-iframe.html"));
  expect(f, "HitPay iframe appended to body").toBeTruthy();
  return f as HTMLIFrameElement;
}

function post(frame: HTMLIFrameElement, data: unknown, origin = new URL(frame.src).origin) {
  const ev = new MessageEvent("message", { data, source: frame.contentWindow, origin });
  if (ev.source !== frame.contentWindow) {
    Object.defineProperty(ev, "source", { value: frame.contentWindow });
  }
  act(() => {
    window.dispatchEvent(ev);
  });
}

describe("HitPayEmbed drop-in", () => {
  it("mounts a sandbox iframe hidden and shows the opening state", () => {
    render(
      <HitPayEmbed
        url="https://sandbox.hit-pay.com/@ilwir/req_123"
        paymentRequestId="req_123"
        mode="sandbox"
      />,
    );
    const frame = embedIframe();
    expect(frame.src).toContain("sandbox.hit-pay.com/hitpay-iframe.html");
    expect(frame.src).toContain("post-parent=true");
    expect(frame.style.display).toBe("none");
    expect(screen.getByText(/Opening secure checkout/)).toBeTruthy();
  });

  it("on loaded: shows overlay and sends toggle with paymentRequest", () => {
    render(
      <HitPayEmbed
        url="https://sandbox.hit-pay.com/@ilwir/req_123"
        paymentRequestId="req_123"
        mode="sandbox"
      />,
    );
    const frame = embedIframe();
    const send = vi.spyOn(frame.contentWindow as Window, "postMessage");
    post(frame, { type: "loaded" });
    expect(frame.style.display).toBe("block");
    expect(document.body.style.overflow).toBe("hidden");
    expect(screen.getByText(/Secure checkout opened/)).toBeTruthy();
    expect(send).toHaveBeenCalledTimes(1);
    const [msg, origin] = send.mock.calls[0] as unknown as [any, string];
    expect(origin).toBe("*");
    expect(msg.type).toBe("toggle");
    expect(msg.props.defaultUrl).toBe("https://sandbox.hit-pay.com/@ilwir/req_123");
    expect(msg.props.checkoutOptions).toEqual({ paymentRequest: "req_123" });
    expect(msg.props.domain).toBe("sandbox.hit-pay.com");
  });

  it("ignores messages from other windows", () => {
    render(
      <HitPayEmbed
        url="https://sandbox.hit-pay.com/@ilwir/req_123"
        paymentRequestId="req_123"
        mode="sandbox"
      />,
    );
    const frame = embedIframe();
    act(() => {
      window.dispatchEvent(new MessageEvent("message", { data: { type: "loaded" } }));
    });
    expect(frame.style.display).toBe("none");
  });

  it("success → onSuccess; toggle while visible → hide + onClose", () => {
    const onSuccess = vi.fn();
    const onClose = vi.fn();
    render(
      <HitPayEmbed
        url="https://sandbox.hit-pay.com/@ilwir/req_123"
        paymentRequestId="req_123"
        mode="sandbox"
        onSuccess={onSuccess}
        onClose={onClose}
      />,
    );
    const frame = embedIframe();
    post(frame, { type: "loaded" });
    post(frame, { type: "success" });
    expect(onSuccess).toHaveBeenCalledTimes(1);
    post(frame, { type: "toggle" });
    expect(frame.style.display).toBe("none");
    expect(document.body.style.overflow).toBe("");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("ignores a success message that does not come from HitPay's own origin", () => {
    const onSuccess = vi.fn();
    render(
      <HitPayEmbed
        url="https://sandbox.hit-pay.com/@ilwir/req_123"
        paymentRequestId="req_123"
        mode="sandbox"
        onSuccess={onSuccess}
      />,
    );
    const frame = embedIframe();
    post(frame, { type: "success" }, "https://evil.example");
    post(frame, { type: "success" }, "https://hit-pay.com");
    expect(onSuccess).not.toHaveBeenCalled();
    post(frame, { type: "success" });
    expect(onSuccess).toHaveBeenCalledTimes(1);
  });

  it("error → onError + retry UI; retry remounts a fresh iframe", () => {
    const onError = vi.fn();
    render(
      <HitPayEmbed
        url="https://sandbox.hit-pay.com/@ilwir/req_123"
        paymentRequestId="req_123"
        mode="sandbox"
        onError={onError}
      />,
    );
    const frame = embedIframe();
    post(frame, { type: "error", error: "boom" });
    expect(onError).toHaveBeenCalledWith("boom");
    expect(screen.getByText(/Could not open the embedded checkout/)).toBeTruthy();
    act(() => {
      screen.getByRole("button", { name: /Retry/ }).click();
    });
    const frames = Array.from(document.body.querySelectorAll("iframe")).filter((el) =>
      (el as HTMLIFrameElement).src.includes("hitpay-iframe.html"),
    );
    expect(frames.length).toBe(1);
    expect(screen.getByText(/Opening secure checkout/)).toBeTruthy();
  });

  it("unmount removes the iframe and restores scroll", () => {
    const { unmount } = render(
      <HitPayEmbed
        url="https://hit-pay.com/@ilwir/req_9"
        paymentRequestId="req_9"
        mode="live"
      />,
    );
    const frame = embedIframe();
    expect(frame.src).toContain("hit-pay.com/hitpay-iframe.html");
    post(frame, { type: "loaded" });
    expect(document.body.style.overflow).toBe("hidden");
    unmount();
    const left = Array.from(document.body.querySelectorAll("iframe")).filter((el) =>
      (el as HTMLIFrameElement).src.includes("hitpay-iframe.html"),
    );
    expect(left.length).toBe(0);
    expect(document.body.style.overflow).toBe("");
  });
});
