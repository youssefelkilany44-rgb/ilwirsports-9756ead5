/**
 * Boot-time diagnostics for the cold-start investigation.
 *
 * Module scope is per isolate, so `BOOT_AT` is the moment this worker first
 * loaded the module and `REQUEST_COUNT` counts requests handled by the same
 * isolate. Read together they separate "the seconds were spent before the
 * handler ran" from "the handler itself is slow", and they show whether two
 * consecutive requests even landed on the same instance.
 *
 * Exposes a duration and a counter only - no data, no identifiers. Remove once
 * the cold-start question is settled.
 */
const BOOT_AT = Date.now();
let REQUEST_COUNT = 0;

export function bootTraceHeaders(): Record<string, string> {
  REQUEST_COUNT += 1;
  return {
    "x-ilwir-since-boot-ms": String(Date.now() - BOOT_AT),
    "x-ilwir-isolate-reqs": String(REQUEST_COUNT),
  };
}
