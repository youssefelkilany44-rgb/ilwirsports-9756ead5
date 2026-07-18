const MARKETPLACE_BOILERPLATE = [
  "download the aliexpress app",
  "welcome sign in / register",
  "help center",
  "disputes & reports",
  "return&refund policy",
  "aliexpress multi-language sites",
  "browse by category",
  "alibaba group",
  "intellectual property protection",
  "terms of use",
  "privacy policy",
  "russian, portuguese, spanish",
  "all popular, product, promotion",
];

function cleanReaderTitle(value: string | null): string | null {
  if (!value) return null;
  const cleaned = value
    .replace(/\s+-\s+AliExpress(?:\s+\d+)?\s*$/i, "")
    .replace(/\s+\|\s+(?:Shopee|Amazon).*$/i, "")
    .trim();
  return cleaned || null;
}

function readerImageScore(alt: string, url: string): number {
  const haystack = `${alt} ${url}`.toLowerCase();
  if (
    /\.gif(?:$|[?#])/.test(url) ||
    /(?:^|\D)(?:24|32|48|64|65|70)x(?:24|32|48|64|65|70)(?:\D|$)/.test(url)
  ) {
    return -100;
  }
  if (
    /(?:logo|search by image|all categories|qr code|payment|license|icon|avatar)/.test(haystack)
  ) {
    return -100;
  }

  let score = 0;
  if (/alicdn\.com\/kf\/|aliexpress-media\.com\/kf\//.test(url)) score += 30;
  if (/(?:800|960|1000|1200)x(?:800|960|1000|1200)/.test(url)) score += 45;
  else if (/(?:400|500|600|640|720)x(?:400|500|600|640|720)/.test(url)) score += 30;
  else if (/220x220/.test(url)) score += 10;
  if (/\.avif(?:$|[?#])|\.webp(?:$|[?#])|\.jpe?g(?:$|[?#])|\.png(?:$|[?#])/.test(url)) score += 5;
  return score;
}

export function parsePublicReaderProduct(markdown: string) {
  const rawTitle = markdown.match(/^Title:\s*(.+)$/im)?.[1]?.trim() ?? null;
  const blockedPage = `${rawTitle ?? ""}\n${markdown}`.toLowerCase();
  if (
    blockedPage.includes("captcha interception") ||
    blockedPage.includes("detected unusual traffic") ||
    blockedPage.includes("verify you are human") ||
    blockedPage.includes("access denied")
  ) {
    return {
      title: null,
      description: null,
      images: [] as string[],
      price_cents: null,
      currency: null,
    };
  }
  const title = cleanReaderTitle(rawTitle);
  const images = Array.from(markdown.matchAll(/!\[([^\]]*)\]\((https?:\/\/[^)\s]+)[^)]*\)/gi))
    .map((match) => ({ alt: match[1], url: match[2], score: readerImageScore(match[1], match[2]) }))
    .filter((image) => image.score >= 0)
    .sort((a, b) => b.score - a.score)
    .map((image) => image.url)
    .filter((url, index, all) => all.indexOf(url) === index)
    .slice(0, 8);
  const content = markdown.split(/^Markdown Content:\s*$/im)[1] ?? markdown;
  const paragraphs = content
    .split(/\n{2,}/)
    .map((part) =>
      part
        .replace(/!\[[^\]]*\]\([^)]+\)/g, "")
        .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
        .replace(/^#{1,6}\s+/gm, "")
        .replace(/[*_`>|]/g, "")
        .replace(/\s+/g, " ")
        .trim(),
    )
    .filter((part) => part.length >= 35 && part.length <= 1200)
    .filter((part) => {
      const lower = part.toLowerCase();
      return !MARKETPLACE_BOILERPLATE.some((phrase) => lower.includes(phrase));
    })
    .slice(0, 6);
  const priceMatch = content.match(/(?:MYR|RM)\s*([0-9]+(?:[.,][0-9]{1,2})?)/i);
  const price = priceMatch ? Number(priceMatch[1].replace(",", ".")) : NaN;
  return {
    title,
    description: paragraphs.join("\n\n").slice(0, 8000) || null,
    images,
    price_cents: Number.isFinite(price) && price > 0 ? Math.round(price * 100) : null,
    currency: Number.isFinite(price) && price > 0 ? "MYR" : null,
  };
}
