export interface LintIssue {
  severity: "error" | "warning" | "info";
  code: string;
  message: string;
  path: string;
  yaml_line: number | null;
  c_line: number | null;
}

export interface WitnessLocation {
  file_name: string;
  line: number | null;
  column: number | null;
  function: string | null;
}

export interface WitnessItem {
  id: string;
  entry_index: number;
  entry_type: string;
  kind: "invariant" | "waypoint";
  item_type: string;
  action: string | null;
  location: WitnessLocation;
  value: string | null;
  format: string | null;
  explanation: string;
  yaml_line: number | null;
  segment_index: number | null;
  is_weak: boolean;
  weakness_reason: string | null;
}

export interface WitnessMetadata {
  format_version: string | null;
  uuid: string | null;
  creation_time: string | null;
  producer: Record<string, string>;
  task: Record<string, unknown>;
}

export interface ParsedEntry {
  entry_index: number;
  entry_type: string;
  metadata: WitnessMetadata;
  items: WitnessItem[];
  yaml_line: number | null;
}

export interface LoopInfo {
  line: number;
  kind: string;
  snippet: string;
  function_name: string | null;
  has_invariant: boolean;
}

export interface ParseAndLintResponse {
  valid: boolean;
  error_count: number;
  warning_count: number;
  info_count: number;
  issues: LintIssue[];
  entries: ParsedEntry[];
  loops: LoopInfo[];
  c_line_count: number;
}

export interface SampleSummary {
  id: string;
  title: string;
  description: string;
  category: "correctness" | "violation" | "repair_demo";
  c_filename: string;
  witness_filename: string;
}

export interface SampleDetail extends SampleSummary {
  c_code: string;
  witness_yaml: string;
  analysis: ParseAndLintResponse;
}

export interface RepairInvariantResponse {
  c_expression: string;
  format: string;
  explanation: string;
  yaml_snippet: string;
  updated_witness_yaml: string;
  lint_result: ParseAndLintResponse;
  provider_used: string;
}
