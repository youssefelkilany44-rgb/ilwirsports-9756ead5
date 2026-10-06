/**
 * SSRF guard for server-side fetches of admin-supplied URLs.
 *
 * Used by product import / image rehost / brand-image pipelines.
 *
 * Blocks:
 *   - non-http(s) schemes (file:, gopher:, data:, ftp:, etc.)
 *   - hostnames that resolve to loopback, link-local, private, or
 *     cloud-metadata IP ranges (IPv4 + IPv6)
 *
 * Allows legitimate public hosts (api.apify.com, public product pages,
 * public image CDNs like *.shopifycdn.com, *.susercontent.com, etc.) —
 * any public unicast IP passes.
 *
 * Server-only (uses `dns/promises` + `net`). Do NOT import from client code.
 */
// `node:dns` is imported lazily inside the resolver: a static import gets
// rewritten to __vite-browser-external in the client build and fails there.


// Local IP-family detection. Avoids importing `node:net`, which the client
// build resolves to __vite-browser-external and fails on.
const IPV4_RE = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;
function isIP(value: string): 0 | 4 | 6 {
  if (IPV4_RE.test(value)) return 4;
  // Loose IPv6 check: hex groups / "::" compression, optional zone id.
  const v6 = value.replace(/%.*$/, "");
  if (/^[0-9a-fA-F:]+$/.test(v6) && v6.includes(":")) return 6;
  return 0;
}


export class SsrfBlockedError extends Error {
  constructor(msg: string) {
    super(msg);
    this.name = "SsrfBlockedError";
  }
}

const ALLOWED_PROTOCOLS = new Set(["http:", "https:"]);

function ipv4ToInt(ip: string): number {
  const p = ip.split(".").map((n) => Number(n));
  return ((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3];
}

function isBlockedIPv4(ip: string): boolean {
  const n = ipv4ToInt(ip);
  const inRange = (cidr: string) => {
    const [base, bitsStr] = cidr.split("/");
    const bits = Number(bitsStr);
    const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
    return (ipv4ToInt(base) & mask) === (n & mask);
  };
  return [
    "0.0.0.0/8",
    "10.0.0.0/8",
    "127.0.0.0/8",
    "169.254.0.0/16", // link-local + AWS/GCP/Azure metadata (169.254.169.254)
    "172.16.0.0/12",
    "192.0.0.0/24",
    "192.168.0.0/16",
    "198.18.0.0/15",
    "100.64.0.0/10", // CGNAT
    "224.0.0.0/4", // multicast
    "240.0.0.0/4", // reserved
    "255.255.255.255/32",
  ].some(inRange);
}

function isBlockedIPv6(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === "::" || lower === "::1") return true;
  // IPv4-mapped: ::ffff:a.b.c.d → reuse v4 check
  const v4mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (v4mapped) return isBlockedIPv4(v4mapped[1]);
  // fc00::/7 (unique local), fe80::/10 (link-local), fec0::/10 (site-local, deprecated)
  if (/^f[cd][0-9a-f]{2}:/.test(lower)) return true;
  if (/^fe[89ab][0-9a-f]:/.test(lower)) return true;
  // GCP metadata via IPv6: fd00:ec2::254
  if (lower.startsWith("fd00:ec2")) return true;
  return false;
}

function isBlockedIp(ip: string): boolean {
  const fam = isIP(ip);
  if (fam === 4) return isBlockedIPv4(ip);
  if (fam === 6) return isBlockedIPv6(ip);
  return true; // unparseable → block
}

/**
 * Validate that `urlStr` is safe to fetch server-side.
 * Throws SsrfBlockedError if the scheme is disallowed or the hostname
 * resolves to a private / loopback / link-local / metadata IP.
 */
export async function assertSafeUrl(urlStr: string): Promise<void> {
  let u: URL;
  try {
    u = new URL(urlStr);
  } catch {
    throw new SsrfBlockedError("Invalid URL");
  }
  if (!ALLOWED_PROTOCOLS.has(u.protocol)) {
    throw new SsrfBlockedError(`Blocked URL scheme: ${u.protocol}`);
  }
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (!host) throw new SsrfBlockedError("Missing hostname");

  // Direct IP literal in URL — check immediately
  const fam = isIP(host);
  if (fam !== 0) {
    if (isBlockedIp(host)) {
      throw new SsrfBlockedError(`Blocked private/internal address: ${host}`);
    }
    return;
  }

  // Disallow obviously local names
  const lower = host.toLowerCase();
  if (
    lower === "localhost" ||
    lower.endsWith(".localhost") ||
    lower.endsWith(".local") ||
    lower.endsWith(".internal")
  ) {
    throw new SsrfBlockedError(`Blocked internal hostname: ${host}`);
  }

  // Resolve via DNS — block if ANY resolved address is private/loopback/etc.
  // Spec 017 FR-017-10 (D-016): production runs on Cloudflare Workers, where
  // `node:dns` does not exist and `new Function(...)` (eval) is forbidden, so
  // the old lookup ALWAYS threw → every public URL was refused ("resolved to a
  // private address"). Resolve with DNS-over-HTTPS instead; still fail closed.
  let addrs: { address: string; family: number }[];
  try {
    addrs = await resolveHostViaDoh(host);
  } catch {
    throw new SsrfBlockedError(`DNS resolution failed for ${host}`);
  }
  if (!addrs.length) throw new SsrfBlockedError(`No addresses for ${host}`);
  for (const a of addrs) {
    if (isBlockedIp(a.address)) {
      throw new SsrfBlockedError(`Host ${host} resolves to blocked address ${a.address}`);
    }
  }
}


const DOH_ENDPOINTS = ["https://cloudflare-dns.com/dns-query", "https://dns.google/resolve"];

/**
 * A + AAAA lookup over DNS-over-HTTPS (JSON API). Returns every address so
 * the caller can refuse if ANY is private. Tries a second resolver if the
 * first fails; throws if neither answers.
 */
export async function resolveHostViaDoh(
  host: string,
  fetchFn: typeof fetch = globalThis.fetch,
): Promise<{ address: string; family: number }[]> {
  let lastErr: unknown = null;
  for (const endpoint of DOH_ENDPOINTS) {
    try {
      const out: { address: string; family: number }[] = [];
      for (const [type, family] of [["A", 4], ["AAAA", 6]] as const) {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 3000);
        try {
          const res = await fetchFn(`${endpoint}?name=${encodeURIComponent(host)}&type=${type}`, {
            headers: { accept: "application/dns-json" },
            signal: ctrl.signal,
          });
          if (!res.ok) throw new Error(`doh_http_${res.status}`);
          const body = (await res.json()) as { Status?: number; Answer?: Array<{ type: number; data: string }> };
          // Status 0 = NOERROR, 3 = NXDOMAIN (no records — not an error for one family).
          if (body.Status !== 0 && body.Status !== 3) throw new Error(`doh_status_${body.Status}`);
          const want = type === "A" ? 1 : 28;
          for (const a of body.Answer ?? []) {
            if (a.type === want && isIP(a.data) === family) out.push({ address: a.data, family });
          }
        } finally {
          clearTimeout(timer);
        }
      }
      return out;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("doh_failed");
}
