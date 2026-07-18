import { describe, expect, it } from "vitest";
import { parsePublicReaderProduct } from "@/lib/product-import-reader";

describe("public product reader parser", () => {
  it("keeps real marketplace product data and rejects marketplace chrome", () => {
    const parsed = parsePublicReaderProduct(`Title: Smart Tasbih Ring - AliExpress 1420

Markdown Content:
![All Categories](https://ae-pic-a1.aliexpress-media.com/kf/logo.png)
![Search by image](https://ae-pic-a1.aliexpress-media.com/kf/search/48x48.png)
![Product](https://ae-pic-a1.aliexpress-media.com/kf/product.jpg_960x960q75.jpg_.avif)

Download the AliExpress app and visit the Help Center for disputes & reports.

Russian, Portuguese, Spanish, French, German, Italian, Dutch, Turkish.

All Popular, Product, Promotion, Low Price, Great Value, Reviews.

Smart vibration reminders support a focused daily dhikr routine.

MYR 24.50`);

    expect(parsed.title).toBe("Smart Tasbih Ring");
    expect(parsed.images).toEqual([
      "https://ae-pic-a1.aliexpress-media.com/kf/product.jpg_960x960q75.jpg_.avif",
    ]);
    expect(parsed.description).toBe(
      "Smart vibration reminders support a focused daily dhikr routine.",
    );
    expect(parsed.price_cents).toBe(2450);
    expect(parsed.currency).toBe("MYR");
  });

  it("rejects marketplace CAPTCHA pages as product data", () => {
    const parsed = parsePublicReaderProduct(`Title: Captcha Interception

Markdown Content:
Sorry, we have detected unusual traffic from your network.
![Logo](https://img.alicdn.com/captcha.png)`);

    expect(parsed).toEqual({
      title: null,
      description: null,
      images: [],
      price_cents: null,
      currency: null,
    });
  });

  it("does not treat URL Source as a product title when reader title is empty", () => {
    const parsed = parsePublicReaderProduct(`Title:

URL Source: https://s.shopee.com.my/6pzDgDSgzZ

Warning: This page maybe requiring CAPTCHA, please make sure you are authorized to access this page.

Markdown Content:`);

    expect(parsed).toEqual({
      title: null,
      description: null,
      images: [],
      price_cents: null,
      currency: null,
    });
  });

  it("rejects marketplace login and unavailable shells", () => {
    const parsed = parsePublicReaderProduct(`Title: Shopee Malaysia | Free Shipping Across Malaysia

Markdown Content:
Page Unavailable
You are not logged in. Log in to continue.`);

    expect(parsed).toEqual({
      title: null,
      description: null,
      images: [],
      price_cents: null,
      currency: null,
    });
  });
});
