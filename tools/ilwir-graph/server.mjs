// ILWIR graph MCP server — stdio, zero dependencies.
// Tools return small subgraphs so agents ground navigation in ~hundreds of
// tokens instead of multi-grep exploration. Never dumps the whole graph.
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const ROOT = dirname(dirname(fileURLToPath(new URL(".", import.meta.url))));
const GRAPH = join(ROOT, "graphify-out-full", "graph.json");

function load() {
  if (!existsSync(GRAPH)) {
    // One-time lazy build so fresh clones work with zero setup.
    try {
      execFileSync("node", [join(ROOT, "tools/ilwir-graph/build.mjs"), "--full"], { encoding: "utf8", timeout: 600000 });
    } catch { /* fall through to empty */ }
  }
  if (!existsSync(GRAPH)) return { nodes: [], edges: [] };
  return JSON.parse(readFileSync(GRAPH, "utf8"));
}
const byId = (g) => new Map(g.nodes.map((n) => [n.id, n]));
const adj = (g) => {
  const m = new Map();
  for (const e of g.edges) {
    if (!m.has(e.from)) m.set(e.from, []);
    if (!m.has(e.to)) m.set(e.to, []);
    m.get(e.from).push({ dir: "out", kind: e.kind, id: e.to });
    m.get(e.to).push({ dir: "in", kind: e.kind, id: e.from });
  }
  return m;
};
const slim = (n) => ({ id: n.id, group: n.group, label: n.label, lines: n.lines });

const TOOLS = {
  graph_stats: { desc: "Graph size, groups, top hubs. Start here.", args: {} },
  graph_search: { desc: "Find files by name fragment. Returns ≤20.", args: { q: "string (required)" } },
  graph_neighbors: {
    desc: "1-hop subgraph around a file (imports + importers + docs). Returns ≤25 nodes.",
    args: { id: "string path (required)", kinds: "optional comma list e.g. imports,documents" },
  },
  graph_hubs: { desc: "Highest-degree nodes, optional group filter. Returns ≤15.", args: { group: "optional", n: "optional int" } },
  graph_path: { desc: "Shortest path between two files (dependency chain).", args: { a: "required", b: "required" } },
  graph_rebuild: { desc: "Incremental rebuild after code changes. Returns new counts.", args: {} },
};

function run(name, a = {}) {
  const g = load();
  const ids = byId(g), A = adj(g);
  switch (name) {
    case "graph_stats": {
      const groups = {};
      for (const n of g.nodes) groups[n.group] = (groups[n.group] || 0) + 1;
      const deg = new Map();
      for (const e of g.edges) { deg.set(e.from, (deg.get(e.from) || 0) + 1); deg.set(e.to, (deg.get(e.to) || 0) + 1); }
      const hubs = [...deg.entries()].sort((x, y) => y[1] - x[1]).slice(0, 10).map(([id, d]) => ({ id, degree: d }));
      return { nodes: g.nodes.length, edges: g.edges.length, groups, hubs };
    }
    case "graph_search": {
      const q = String(a.q || "").toLowerCase();
      if (!q) throw new Error("q required");
      return g.nodes.filter((n) => n.id.toLowerCase().includes(q)).slice(0, 20).map(slim);
    }
    case "graph_neighbors": {
      const id = String(a.id || "");
      if (!ids.has(id)) {
        const sug = g.nodes.filter((n) => n.id.toLowerCase().includes(id.toLowerCase())).slice(0, 5).map((n) => n.id);
        throw new Error("unknown id. suggestions: " + JSON.stringify(sug));
      }
      const kinds = a.kinds ? new Set(String(a.kinds).split(",")) : null;
      const list = (A.get(id) || []).filter((e) => !kinds || kinds.has(e.kind)).slice(0, 25);
      return { node: slim(ids.get(id)), neighbors: list.map((e) => ({ ...e, ...(ids.has(e.id) ? { group: ids.get(e.id).group } : {}) })) };
    }
    case "graph_hubs": {
      const deg = new Map();
      for (const e of g.edges) { deg.set(e.from, (deg.get(e.from) || 0) + 1); deg.set(e.to, (deg.get(e.to) || 0) + 1); }
      let arr = [...deg.entries()];
      if (a.group) arr = arr.filter(([id]) => ids.get(id)?.group === a.group);
      return arr.sort((x, y) => y[1] - x[1]).slice(0, Math.min(Number(a.n) || 15, 30))
        .map(([id, d]) => ({ id, group: ids.get(id)?.group, degree: d }));
    }
    case "graph_path": {
      const { a: s, b: t } = a;
      if (!ids.has(s) || !ids.has(t)) throw new Error("unknown endpoint");
      const prev = new Map([[s, null]]), q = [s];
      while (q.length) {
        const c = q.shift();
        if (c === t) break;
        for (const e of (A.get(c) || [])) if (!prev.has(e.id)) { prev.set(e.id, c); q.push(e.id); }
      }
      if (!prev.has(t)) return { path: null };
      const path = [];
      for (let c = t; c; c = prev.get(c)) path.unshift(c);
      return { path };
    }
    case "graph_rebuild": {
      const out = execFileSync("node", [join(ROOT, "tools/ilwir-graph/build.mjs")], { encoding: "utf8", timeout: 300000 });
      return JSON.parse(out.trim().split("\n").pop());
    }
    default: throw new Error("unknown tool " + name);
  }
}

let buf = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  buf += chunk;
  let i;
  while ((i = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, i).trim();
    buf = buf.slice(i + 1);
    if (!line) continue;
    let msg;
    try { msg = JSON.parse(line); } catch { continue; }
    const ok = (result) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result }) + "\n");
    const err = (message) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: msg.id, error: { code: -32000, message: String(message) } }) + "\n");
    try {
      if (msg.method === "initialize") ok({ protocolVersion: "2024-11-05", capabilities: { tools: {} }, serverInfo: { name: "ilwir-graph", version: "1.0.0" } });
      else if (msg.method === "notifications/initialized") { /* ack nothing */ }
      else if (msg.method === "tools/list") ok({ tools: Object.entries(TOOLS).map(([name, t]) => ({ name, description: t.desc, inputSchema: { type: "object", properties: Object.fromEntries(Object.entries(t.args).map(([k, v]) => [k, { type: "string", description: v }])) } })) });
      else if (msg.method === "tools/call") ok({ content: [{ type: "text", text: JSON.stringify(run(msg.params?.name, msg.params?.arguments || {}), null, 1) }] });
      else if (String(msg.method || "").startsWith("notifications/")) { /* ignore */ }
      else err("method not found: " + msg.method);
    } catch (e) { err(e && e.message ? e.message : e); }
  }
});
