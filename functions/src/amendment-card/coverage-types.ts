export type CoverageKind =
  "deferred" | "query_failed" | "unconfirmed_link" | "document_missing" | "coverage_limit";
export type CoverageIssue = {
  id: string;
  source: string;
  provider: string | null;
  kind: CoverageKind;
  area: string;
  reason: string;
  checkedAt: string | null;
  sourcePublishedAt: string | null;
  lastSuccessAt: string | null;
  preserved: boolean;
  reference: string | null;
  evidence: { source: string; id: string }[];
};
export type CoverageItem = {
  amendment: string;
  year: number;
  type: "individual" | "collective";
  issues: CoverageIssue[];
  confirmed: { key: string; label: string; amount: number }[];
};
export type CoverageNotice = {
  source: string;
  kind: CoverageKind | "historical" | "legacy";
  reason: string;
  checkedAt: string | null;
  sourcePublishedAt: string | null;
};
export type CoverageReport = {
  version: 1;
  year: number;
  generatedAt: string;
  totalAmendments: number;
  items: CoverageItem[];
  general: CoverageNotice[];
  compatibility: boolean;
};
export type CoverageFilter = {
  query: string;
  source: string;
  kind: string;
  type: "all" | "individual" | "collective";
};
