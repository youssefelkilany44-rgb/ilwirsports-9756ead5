#!/usr/bin/env node
/**
 * Discovery-rails latency benchmark.
 *
 * Hits the public /discover route (which invokes the getDiscoveryRails
 * server fn) N times against a target URL and reports p50/p95/p99 plus
 * mean/min/max in milliseconds. Useful for spot-checking the in-memory
 * cache hit ratio and the new partial-index migration's effect on cold
 * queries.
 *
 * Usage:
 *   BENCH_URL=https://ilwirsports.lovable.app/discover \
 *   BENCH_RUNS=80 BENCH_CONCURRENCY=4 \
 *   node scripts/bench-discover-rails.mjs
 *
 * Notes:
 *   - First request per process is cold (cache empty); subsequent runs
 *     hit the 60s TTL cache. Set BENCH_BUST=1 to append a cache-busting
 *     query string per request to measure cold-path latency.
 */
const URL_ = process.env.BENCH_URL ?? "http://localhost:8080/discover";
const RUNS = Number(process.env.BENCH_RUNS ?? 60);
const CONCURRENCY = Math.max(1, Number(process.env.BENCH_CONCURRENCY ?? 4));
const BUST = process.env.BENCH_BUST === "1";

function pct(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length));
  return sorted[idx];
}

async function timed(i) {
  const url = BUST ? `${URL_}${URL_.includes("?") ? "&" : "?"}_=${Date.now()}_${i}` : URL_;
  const t0 = performance.now();
  const res = await fetch(url, { headers: { "cache-control": "no-cache" } });
  await res.arrayBuffer();
  return { ms: performance.now() - t0, status: res.status };
}

async function worker(queue, results) {
  while (queue.length) {
    const i = queue.shift();
    try {
      results.push(await timed(i));
    } catch (e) {
      results.push({ ms: -1, status: 0, error: String(e?.message ?? e) });
    }
  }
}

(async () => {
  console.log(`Benchmarking ${URL_} — runs=${RUNS} concurrency=${CONCURRENCY} bust=${BUST}`);
  const queue = Array.from({ length: RUNS }, (_, i) => i);
  const results = [];
  const t0 = performance.now();
  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker(queue, results)));
  const wallMs = performance.now() - t0;

  const ok = results.filter((r) => r.status >= 200 && r.status < 400 && r.ms >= 0);
  const bad = results.filter((r) => !(r.status >= 200 && r.status < 400) || r.ms < 0);
  const times = ok.map((r) => r.ms).sort((a, b) => a - b);
  const mean = times.reduce((a, b) => a + b, 0) / (times.length || 1);

  console.log("");
  console.log(`Wall:        ${wallMs.toFixed(0)} ms`);
  console.log(`Throughput:  ${(ok.length / (wallMs / 1000)).toFixed(2)} req/s`);
  console.log(`OK / total:  ${ok.length} / ${results.length}`);
  if (bad.length) {
    console.log(`Errors:      ${bad.length}`);
    for (const b of bad.slice(0, 3)) console.log(`  - status=${b.status} ${b.error ?? ""}`);
  }
  console.log("");
  console.log("Latency (ms):");
  console.log(`  min   ${times[0]?.toFixed(1) ?? "—"}`);
  console.log(`  mean  ${mean.toFixed(1)}`);
  console.log(`  p50   ${pct(times, 50).toFixed(1)}`);
  console.log(`  p95   ${pct(times, 95).toFixed(1)}`);
  console.log(`  p99   ${pct(times, 99).toFixed(1)}`);
  console.log(`  max   ${times[times.length - 1]?.toFixed(1) ?? "—"}`);

  process.exit(bad.length ? 1 : 0);
})();
