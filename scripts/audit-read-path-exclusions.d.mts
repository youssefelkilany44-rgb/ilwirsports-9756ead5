export type ExclusionVerdict =
  | "product-rule"
  | "publication"
  | "authorization"
  | "guard"
  | "parameter"
  | "UNCLAIMED";

export type ExclusionClaim = {
  fn: string;
  predicate: string;
  verdict: Exclude<ExclusionVerdict, "UNCLAIMED">;
  spec?: string | null;
  anchor?: string;
  reason?: string;
};

export type ClassifiedExclusion = {
  predicate: string;
  claim: ExclusionClaim | null;
  verdict: ExclusionVerdict;
};

export type AuditRow = {
  fn: string;
  file: string;
  excludes: boolean;
  exclusions: ClassifiedExclusion[];
  violations: ClassifiedExclusion[];
  scopesToCaller: boolean;
};

export declare const READ_PATH_EXCLUSIONS: ExclusionClaim[];
export declare function latestDefinitions(files?: string[]): Map<string, { name: string; body: string; file: string }>;
export declare function classify(name: string, body: string): ClassifiedExclusion[];
export declare function audit(): AuditRow[];
