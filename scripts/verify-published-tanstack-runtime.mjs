#!/usr/bin/env node
import { readFileSync } from "node:fs";

const target = process.argv[2] ?? process.env.PUBLISHED_URL ?? "https://ilwirsports.lovable.app";
const url = new URL("/api/public/debug-runtime", target).toString();
const expected = JSON.parse(readFileSync("package.json", "utf8")).dependencies[
  "@tanstack/react-start"
];

const res = await fetch(url, { headers: { accept: "application/json" } });
const body = await res.json().catch(() => ({}));
const runtime = body?.tanstack?.["@tanstack/react-start"];

console.log(`[post-publish] ${url}`);
console.log(
  `[post-publish] pinned @tanstack/react-start=${expected}; deployed=${runtime ?? "unknown"}`,
);

if (!res.ok || body?.ok !== true) {
  console.error("[post-publish] debug-runtime is not healthy", JSON.stringify(body, null, 2));
  process.exit(1);
}
if (runtime !== expected) {
  console.error(
    `[post-publish] deployed worker bundle does not match package pin (${runtime} !== ${expected})`,
  );
  process.exit(1);
}
console.log(
  "[post-publish] runtime bundle matches pinned TanStack version and critical server-fn probes are healthy",
);
