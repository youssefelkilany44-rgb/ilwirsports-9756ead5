/**
 * Types for scripts/migration-probe.mjs (C2-06 tsc gate). The module is plain JavaScript run by Node; this file only
 * gives the TypeScript test that imports it the shapes of the exports it uses. No runtime code lives here.
 */
export interface ProbeObject {
  kind: string;
  name: string;
  [key: string]: unknown;
}

export function stripSqlComments(sql: string): string;
export function parseQualified(raw: string): unknown;
export function functionIdentityTypes(argsText: string): string[];
export function extractObjects(sqlRaw: string): ProbeObject[];
export function probeSelect(file: string, obj: ProbeObject): string;
export function windowFiles(listText: string): string[];
