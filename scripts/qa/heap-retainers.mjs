/**
 * Bounded, offline heap graph summaries. Raw strings never leave this process.
 * Uses shallow sizes and paths through non-weak edges; does not compute dominators
 * or assign a leak verdict. Run AFTER Chrome has closed, in an approved slot.
 */
import assert from "node:assert/strict";
import { readFileSync, statSync, writeFileSync, existsSync } from "node:fs";
import { resolve, relative, join, sep, isAbsolute } from "node:path";
import { createHash } from "node:crypto";
import { getHeapStatistics } from "node:v8";
import { fileURLToPath } from "node:url";

const LIMITS = {
  fileBytes: 96 * 1024 * 1024, nodes: 600_000, edges: 4_000_000,
  groups: 30_000, candidates: 6, visitsPerPath: 50_000, depth: 30, runtimeMs: 120_000,
};
const NODE_TYPES = new Set(["hidden", "array", "string", "object", "code", "closure", "regexp", "number", "native", "synthetic", "concatenated string", "sliced string", "symbol", "bigint", "object shape"]);
const EDGE_TYPES = new Set(["context", "element", "property", "internal", "hidden", "shortcut", "weak"]);
const fingerprint = (text) => createHash("sha256").update(text).digest("hex").slice(0, 20);
let deadline = Infinity;
function checkTime() { assert.ok(Date.now() < deadline, "Analysis runtime limit"); }
function fixedType(value, allowed) { return allowed.has(value) ? value : "unknown"; }
function category(name, type, detachedness) {
  // Output is always one of these fixed labels, never the matched heap string.
  if (detachedness === 2) return "DIRECTLY_MARKED_DETACHED";
  if (/EventListener|EventHandler|RegisteredEvent/.test(name)) return "EVENT_LISTENER";
  if (/FiberNode|reactFiber|ReactFiber/.test(name)) return "REACT_FIBER";
  if (/system \/ Context|FunctionContext/.test(name)) return "CLOSURE_CONTEXT";
  if (/^(?:Detached )?(?:HTML|SVG|Document|Text|Comment|Node|DOM)/.test(name)) return "DOM_NATIVE";
  if (/^Window|^global |^global$/.test(name)) return "WINDOW_OR_GLOBAL";
  if (/^(?:Map|Set|WeakMap|WeakSet|Query|QueryCache|QueryClient)$/.test(name)) return "COLLECTION_OR_QUERY_CACHE";
  if (type.includes("string")) return "STRING";
  if (type === "closure") return "FUNCTION";
  if (type === "code") return "COMPILED_CODE";
  return "OTHER";
}
function graph(data) {
  const meta = data?.snapshot?.meta;
  assert.ok(meta && Array.isArray(data.nodes) && Array.isArray(data.edges) && Array.isArray(data.strings), "Unsupported snapshot schema");
  const nf = meta.node_fields.length, ef = meta.edge_fields.length;
  const field = (fields, key) => { const value = fields.indexOf(key); assert.ok(value >= 0, "Missing graph field"); return value; };
  const ni = Object.fromEntries(["type", "name", "id", "self_size", "edge_count"].map((key) => [key, field(meta.node_fields, key)]));
  ni.detachedness = meta.node_fields.indexOf("detachedness");
  const ei = Object.fromEntries(["type", "name_or_index", "to_node"].map((key) => [key, field(meta.edge_fields, key)]));
  const count = data.nodes.length / nf, edgeCount = data.edges.length / ef;
  assert.ok(Number.isInteger(count) && count > 0 && count <= LIMITS.nodes, "Node limit/schema");
  assert.ok(Number.isInteger(edgeCount) && edgeCount <= LIMITS.edges, "Edge limit/schema");
  assert.equal(data.snapshot.node_count, count);
  assert.equal(data.snapshot.edge_count, edgeCount);
  const nodeTypes = meta.node_types[ni.type], edgeTypes = meta.edge_types[ei.type];
  const value = (ordinal, key) => data.nodes[ordinal * nf + ni[key]];
  const type = (ordinal) => fixedType(nodeTypes[value(ordinal, "type")], NODE_TYPES);
  assert.equal(type(0), "synthetic", "Unsupported graph root");
  const detached = (ordinal) => ni.detachedness < 0 ? null : data.nodes[ordinal * nf + ni.detachedness];
  const name = (ordinal) => String(data.strings[value(ordinal, "name")] ?? "");
  const hashes = new Map();
  const hashName = (ordinal) => {
    const index = value(ordinal, "name");
    if (!hashes.has(index)) hashes.set(index, fingerprint(name(ordinal)));
    return hashes.get(index);
  };
  const group = (ordinal) => {
    const t = type(ordinal);
    const hash = ["object", "native", "closure", "array"].includes(t) ? hashName(ordinal) : null;
    return { key: t + ":" + (hash ?? "all"), type: t, nameFingerprint: hash, category: category(name(ordinal), t, null) };
  };
  const describe = (ordinal) => ({
    nodeId: value(ordinal, "id"), type: type(ordinal), selfSize: value(ordinal, "self_size"),
    detachednessCode: detached(ordinal), category: category(name(ordinal), type(ordinal), detached(ordinal)),
    nameFingerprint: hashName(ordinal),
  });
  const edgeType = (offset) => fixedType(edgeTypes[data.edges[offset + ei.type]], EDGE_TYPES);
  const describeEdge = (offset) => {
    const t = edgeType(offset), nameOrIndex = data.edges[offset + ei.name_or_index];
    return {
      type: t,
      nameFingerprint: ["element", "hidden"].includes(t) ? null : fingerprint(String(data.strings[nameOrIndex] ?? "")),
      numericIndex: ["element", "hidden"].includes(t) ? nameOrIndex : null,
    };
  };
  const walkEdges = (visit) => {
    let offset = 0;
    for (let from = 0; from < count; from++) {
      if (from % 10_000 === 0) checkTime();
      const n = value(from, "edge_count");
      assert.ok(Number.isInteger(n) && n >= 0 && offset + n * ef <= data.edges.length, "Invalid edge count");
      for (let k = 0; k < n; k++, offset += ef) {
        const to = data.edges[offset + ei.to_node] / nf;
        assert.ok(Number.isInteger(to) && to >= 0 && to < count, "Invalid edge destination");
        visit(from, to, offset, edgeType(offset));
      }
    }
    assert.equal(offset, data.edges.length);
  };
  return { data, meta, nf, count, edgeCount, value, type, detached, group, describe, describeEdge, walkEdges };
}
function summarize(g, keepIds = false) {
  const groups = new Map(), types = {}, ids = keepIds ? new Set() : null;
  let selfSize = 0, directlyMarkedDetached = 0;
  for (let i = 0; i < g.count; i++) {
    if (i % 10_000 === 0) checkTime();
    const descriptor = g.group(i), size = g.value(i, "self_size"), t = descriptor.type;
    const entry = groups.get(descriptor.key) ?? { ...descriptor, count: 0, selfSize: 0 };
    entry.count++; entry.selfSize += size; groups.set(descriptor.key, entry);
    types[t] ??= { count: 0, selfSize: 0 };
    types[t].count++; types[t].selfSize += size;
    selfSize += size;
    if (g.detached(i) === 2) directlyMarkedDetached++;
    ids?.add(g.value(i, "id"));
  }
  assert.ok(groups.size <= LIMITS.groups, "Class group limit");
  return {
    groups, ids,
    public: { nodeCount: g.count, edgeCount: g.edgeCount, selfSize, directlyMarkedDetached, types },
  };
}
function deltas(before, after) {
  return [...new Set([...before.keys(), ...after.keys()])].map((key) => {
    const a = before.get(key), b = after.get(key), descriptor = b ?? a;
    return {
      type: descriptor.type, nameFingerprint: descriptor.nameFingerprint, category: descriptor.category,
      countBefore: a?.count ?? 0, countAfter: b?.count ?? 0,
      countDelta: (b?.count ?? 0) - (a?.count ?? 0),
      selfSizeDelta: (b?.selfSize ?? 0) - (a?.selfSize ?? 0),
    };
  }).filter((row) => row.countDelta || row.selfSizeDelta)
    .sort((a, b) => b.selfSizeDelta - a.selfSizeDelta || b.countDelta - a.countDelta).slice(0, 25);
}
function reverseGraph(g) {
  const offsets = new Uint32Array(g.count + 1);
  g.walkEdges((_from, to, _edge, type) => { if (type !== "weak") offsets[to + 1]++; });
  for (let i = 1; i < offsets.length; i++) offsets[i] += offsets[i - 1];
  const from = new Uint32Array(offsets[g.count]), edge = new Uint32Array(offsets[g.count]);
  const cursor = offsets.slice();
  g.walkEdges((parent, to, position, type) => {
    if (type === "weak") return;
    const slot = cursor[to]++;
    from[slot] = parent; edge[slot] = position;
  });
  return { offsets, from, edge };
}
function retainingPath(g, reverse, target) {
  const visited = new Uint8Array(g.count);
  const child = new Int32Array(g.count).fill(-1), edge = new Int32Array(g.count).fill(-1);
  const queue = new Uint32Array(LIMITS.visitsPerPath), depth = new Uint16Array(LIMITS.visitsPerPath);
  let head = 0, tail = 1, found = target === 0, limited = false;
  queue[0] = target; visited[target] = 1;
  while (head < tail && !found) {
    checkTime();
    const node = queue[head], level = depth[head++];
    if (level >= LIMITS.depth) { limited = true; continue; }
    for (let j = reverse.offsets[node]; j < reverse.offsets[node + 1]; j++) {
      const parent = reverse.from[j];
      if (visited[parent]) continue;
      if (tail >= LIMITS.visitsPerPath) { limited = true; break; }
      visited[parent] = 1; child[parent] = node; edge[parent] = reverse.edge[j];
      queue[tail] = parent; depth[tail++] = level + 1;
      if (parent === 0) { found = true; break; }
    }
    if (tail >= LIMITS.visitsPerPath && !found) break;
  }
  const path = [];
  if (found) {
    let node = 0;
    while (true) {
      path.push({ ...g.describe(node), edgeToNext: node === target ? null : g.describeEdge(edge[node]) });
      if (node === target) break;
      assert.ok(child[node] >= 0 && path.length <= LIMITS.depth + 1);
      node = child[node];
    }
  }
  const incoming = [];
  for (let j = reverse.offsets[target]; j < reverse.offsets[target + 1] && incoming.length < 12; j++) {
    incoming.push({ node: g.describe(reverse.from[j]), edge: g.describeEdge(reverse.edge[j]) });
  }
  return {
    object: g.describe(target), result: found ? "STRONG_EDGE_PATH_TO_SYNTHETIC_ROOT" : limited ? "SEARCH_LIMIT_REACHED" : "NO_PATH_FOUND",
    visited: tail, depthLimit: LIMITS.depth, path, incoming,
    incomingTruncated: reverse.offsets[target + 1] - reverse.offsets[target] > incoming.length,
  };
}
function chooseCandidates(g, baseline, final) {
  const detached = [], growth = new Map();
  const ranked = [...final.groups.values()].map((row) => ({
    key: row.key, type: row.type,
    countDelta: row.count - (baseline.groups.get(row.key)?.count ?? 0),
    sizeDelta: row.selfSize - (baseline.groups.get(row.key)?.selfSize ?? 0),
  })).filter((row) => ["object", "native", "closure"].includes(row.type) && row.countDelta > 0)
    .sort((a, b) => b.sizeDelta - a.sizeDelta || b.countDelta - a.countDelta)
    .slice(0, LIMITS.candidates);
  const wanted = new Set(ranked.map((row) => row.key));
  for (let i = 1; i < g.count; i++) {
    if (i % 10_000 === 0) checkTime();
    if (baseline.ids.has(g.value(i, "id"))) continue;
    const group = g.group(i);
    if (g.detached(i) === 2) { if (detached.length < LIMITS.candidates) detached.push(i); continue; }
    if (wanted.has(group.key) && !growth.has(group.key)) growth.set(group.key, i);
  }
  return [...detached, ...ranked.map((row) => growth.get(row.key)).filter((value) => value !== undefined)].slice(0, LIMITS.candidates);
}
function loadSnapshot(directory, name) {
  const path = join(directory, name + ".heapsnapshot");
  const bytes = statSync(path).size;
  assert.ok(bytes > 0 && bytes <= LIMITS.fileBytes, "Snapshot file cap");
  const text = readFileSync(path, "utf8");
  const sha256 = createHash("sha256").update(text).digest("hex");
  return { graph: graph(JSON.parse(text)), receipt: { name, bytes, sha256 } };
}
async function analyze(directory) {
  assert.equal(typeof global.gc, "function", "Run with --expose-gc");
  assert.ok(getHeapStatistics().heap_size_limit <= 900 * 1024 * 1024, "Run with --max-old-space-size=768 or lower");
  const insideQa = relative(resolve(".qa"), directory);
  assert.ok(insideQa && !isAbsolute(insideQa) && insideQa !== ".." && !insideQa.startsWith(".." + sep), "Read snapshots only from .qa");
  const destination = join(directory, "heap-analysis.json");
  assert.ok(!existsSync(destination), "Refuse to replace earlier heap analysis");
  const capture = JSON.parse(readFileSync(join(directory, "report.json"), "utf8"));
  assert.equal(capture.kind, "GUEST_CDP_MEMORY_OBSERVATION");
  assert.equal(capture.browserDisconnected, true, "Close Chrome before parsing snapshots");
  assert.equal(capture.completedActions, 10);
  assert.equal(capture.stages.length, 3);
  assert.ok(capture.stages.every((row) => row.snapshotComplete));
  assert.equal(capture.stages[0].ui.path, "/store");
  assert.equal(capture.stages[2].ui.path, "/store");
  assert.equal(new Set(capture.stages.map((row) => row.ui.timeOrigin)).size, 1);
  const report = {
    kind: "BOUNDED_HEAP_GRAPH_OBSERVATION", completed: false, startedAt: new Date().toISOString(),
    limits: LIMITS, snapshots: [], retainingPaths: [],
    sourceSha256: createHash("sha256").update(readFileSync(fileURLToPath(import.meta.url))).digest("hex"),
    limitations: [
      "No leak verdict, retained-size estimate, dominator tree, source attribution or automatic fix.",
      "Only directly flagged detachedness=2 is counted; DOM-state propagation is not implemented.",
      "Paths omit weak edges and stop at the synthetic root; a path alone does not establish an unintended lifetime.",
      "Names/properties are fingerprints and fixed categories; raw heap strings are never logged.",
      "One warmed ten-cycle run cannot establish an unbounded growth trend or rule out leaks.",
    ],
  };
  const save = () => writeFileSync(destination, JSON.stringify(report, null, 2));
  deadline = Date.now() + LIMITS.runtimeMs;
  save();
  try {
    report.stage = "baseline"; save();
    let loaded = loadSnapshot(directory, "baseline");
    const baseline = summarize(loaded.graph, true);
    assert.equal(loaded.receipt.sha256, capture.stages[0].snapshotSha256);
    report.snapshots.push({ ...loaded.receipt, ...baseline.public });
    loaded = null; global.gc();
    report.stage = "target"; save();
    loaded = loadSnapshot(directory, "target");
    const target = summarize(loaded.graph);
    assert.equal(loaded.receipt.sha256, capture.stages[1].snapshotSha256);
    report.snapshots.push({ ...loaded.receipt, ...target.public });
    report.targetMinusBaseline = deltas(baseline.groups, target.groups);
    loaded = null; global.gc();
    report.stage = "final"; save();
    loaded = loadSnapshot(directory, "final");
    const final = summarize(loaded.graph);
    assert.equal(loaded.receipt.sha256, capture.stages[2].snapshotSha256);
    report.snapshots.push({ ...loaded.receipt, ...final.public });
    report.finalMinusBaseline = deltas(baseline.groups, final.groups);
    report.stage = "retaining-paths"; save();
    const candidates = chooseCandidates(loaded.graph, baseline, final);
    if (candidates.length) {
      const reverse = reverseGraph(loaded.graph);
      for (const candidate of candidates) report.retainingPaths.push(retainingPath(loaded.graph, reverse, candidate));
    }
    report.completed = true;
    report.verdict = "OBSERVATIONS_ONLY_REVIEW_REQUIRED";
  } catch (error) {
    report.error = { name: error?.name === "AssertionError" ? "AssertionError" : "Error" };
    process.exitCode = 1;
  } finally {
    report.finishedAt = new Date().toISOString();
    save();
    console.log(JSON.stringify({
      event: "heap_analysis", completed: report.completed,
      snapshots: report.snapshots.length, retainingPaths: report.retainingPaths.length,
      verdict: report.verdict ?? "INCOMPLETE",
    }));
  }
}
function selfCheck() {
  const secret = "TEST_PRIVATE_VALUE_MUST_NOT_APPEAR";
  const fixture = {
    snapshot: { node_count: 4, edge_count: 3, meta: {
      node_fields: ["type", "name", "id", "self_size", "edge_count", "detachedness"],
      node_types: [["synthetic", "object", "native"], "string", "number", "number", "number", "number"],
      edge_fields: ["type", "name_or_index", "to_node"],
      edge_types: [["property", "weak"], "string_or_number", "node"],
    } },
    nodes: [0,0,1,0,2,0, 1,1,3,24,1,0, 2,2,5,48,0,2, 1,3,7,24,0,0],
    edges: [0,4,6, 1,4,18, 0,4,12],
    strings: ["", "Window", secret, "WeakOnly", secret],
  };
  const g = graph(fixture), reverse = reverseGraph(g);
  const strong = retainingPath(g, reverse, 2), weak = retainingPath(g, reverse, 3);
  assert.equal(strong.result, "STRONG_EDGE_PATH_TO_SYNTHETIC_ROOT");
  assert.deepEqual(strong.path.map((row) => row.nodeId), [1, 3, 5]);
  assert.equal(strong.object.detachednessCode, 2);
  assert.equal(weak.result, "NO_PATH_FOUND");
  assert.ok(!JSON.stringify([summarize(g).public, strong, weak]).includes(secret));
  console.log(JSON.stringify({ event: "synthetic_graph_checks", passed: 5, realSnapshotsRead: 0 }));
}
if (process.argv.includes("--self-check")) selfCheck();
else if (process.argv.includes("--run")) await analyze(resolve(process.argv[2] ?? ""));
else console.log(JSON.stringify({ event: "PLAN_ONLY_NO_SNAPSHOT_READ", limits: LIMITS }));
