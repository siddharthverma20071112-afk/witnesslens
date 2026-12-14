"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import CodeMirror, { type ReactCodeMirrorRef } from "@uiw/react-codemirror";
import { yaml } from "@codemirror/lang-yaml";
import { oneDark } from "@codemirror/theme-one-dark";
import { EditorView } from "@codemirror/view";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  GitBranch,
  Info,
  ListOrdered,
  Target,
  Wrench,
} from "lucide-react";
import type { LintIssue, ParseAndLintResponse, WitnessItem } from "@/types/witness";

interface WitnessInspectorProps {
  witnessYaml: string;
  onChangeYaml: (next: string) => void;
  analysis: ParseAndLintResponse | null;
  selectedItemId: string | null;
  highlightedYamlLine: number | null;
  onSelectItem: (item: WitnessItem) => void;
  onJumpToCLine: (line: number) => void;
  onRequestRepair: (line: number, currentInvariant: string | null, functionName: string | null) => void;
  isRepairingLine: number | null;
  darkMode: boolean;
  isValidating: boolean;
}

const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1 dark:focus-visible:ring-offset-[#16181D]";

export function WitnessInspector({
  witnessYaml,
  onChangeYaml,
  analysis,
  selectedItemId,
  highlightedYamlLine,
  onSelectItem,
  onJumpToCLine,
  onRequestRepair,
  isRepairingLine,
  darkMode,
  isValidating,
}: WitnessInspectorProps) {
  const [activeTab, setActiveTab] = useState<"timeline" | "yaml">("timeline");
  const [showDiagnostics, setShowDiagnostics] = useState(true);
  const [copiedYaml, setCopiedYaml] = useState(false);

  const rowRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const editorRef = useRef<ReactCodeMirrorRef>(null);

  const allItems = useMemo(() => {
    if (!analysis) return [];
    return analysis.entries.flatMap((e) => e.items);
  }, [analysis]);

  const primaryEntry = analysis?.entries[0];

  useEffect(() => {
    if (selectedItemId && activeTab === "timeline" && rowRefs.current[selectedItemId]) {
      rowRefs.current[selectedItemId]?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    }
  }, [selectedItemId, activeTab]);

  useEffect(() => {
    if (activeTab === "yaml" && highlightedYamlLine && editorRef.current?.view) {
      const view = editorRef.current.view;
      const docLines = view.state.doc.lines;
      const targetLine = Math.max(1, Math.min(highlightedYamlLine, docLines));
      const lineObj = view.state.doc.line(targetLine);
      view.dispatch({
        selection: { anchor: lineObj.from, head: lineObj.to },
        effects: EditorView.scrollIntoView(lineObj.from, { y: "center" }),
      });
    }
  }, [highlightedYamlLine, activeTab]);

  const handleIssueClick = (issue: LintIssue) => {
    if (issue.c_line != null) {
      onJumpToCLine(issue.c_line);
    }
    if (issue.yaml_line != null) {
      setActiveTab("yaml");
      setTimeout(() => {
        const view = editorRef.current?.view;
        if (view) {
          const targetLine = Math.max(1, Math.min(issue.yaml_line!, view.state.doc.lines));
          const lineObj = view.state.doc.line(targetLine);
          view.dispatch({
            selection: { anchor: lineObj.from, head: lineObj.to },
            effects: EditorView.scrollIntoView(lineObj.from, { y: "center" }),
          });
        }
      }, 60);
    }
  };

  const handleCopyYaml = async () => {
    await navigator.clipboard.writeText(witnessYaml);
    setCopiedYaml(true);
    setTimeout(() => setCopiedYaml(false), 1500);
  };

  const yamlExtensions = useMemo(() => [yaml()], []);

  return (
    <section className="flex h-full flex-col overflow-hidden rounded-lg border border-[#E5E7EB] bg-white dark:border-[#262930] dark:bg-[#16181D]">
      {/* Top Tabs & Metadata Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] bg-[#F4F4F5] px-4 py-2 dark:border-[#262930] dark:bg-[#111318]">
        <div className="flex items-center gap-1 rounded-md border border-[#E5E7EB] bg-white p-0.5 dark:border-[#262930] dark:bg-[#16181D]">
          <button
            type="button"
            onClick={() => setActiveTab("timeline")}
            className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors ${focusRing} ${
              activeTab === "timeline"
                ? "bg-blue-600 text-white"
                : "text-[#4B5563] hover:text-[#111827] dark:text-[#9CA3AF] dark:hover:text-[#F3F4F6]"
            }`}
          >
            <ListOrdered className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span className="tabular-nums">Visual Timeline ({allItems.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("yaml")}
            className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors ${focusRing} ${
              activeTab === "yaml"
                ? "bg-blue-600 text-white"
                : "text-[#4B5563] hover:text-[#111827] dark:text-[#9CA3AF] dark:hover:text-[#F3F4F6]"
            }`}
          >
            <Code2 className="h-3.5 w-3.5" strokeWidth={1.75} />
            Raw YAML Editor
          </button>
        </div>

        {/* Metadata Summary */}
        {primaryEntry && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span
              className={`rounded-md border px-2 py-0.5 font-mono font-medium ${
                primaryEntry.entry_type === "violation_sequence"
                  ? "border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                  : "border-emerald-600/30 bg-emerald-600/10 text-emerald-800 dark:text-emerald-300"
              }`}
            >
              {primaryEntry.entry_type}
            </span>
            {primaryEntry.metadata.producer?.name && (
              <span className="rounded-md border border-[#E5E7EB] bg-white px-2 py-0.5 font-medium text-[#374151] dark:border-[#262930] dark:bg-[#16181D] dark:text-[#D1D5DB]">
                {primaryEntry.metadata.producer.name}{" "}
                {primaryEntry.metadata.producer.version || ""}
              </span>
            )}
            <span className="rounded-md border border-[#E5E7EB] bg-white px-2 py-0.5 font-mono tabular-nums text-[#6B7280] dark:border-[#262930] dark:bg-[#16181D] dark:text-[#9CA3AF]">
              v{primaryEntry.metadata.format_version || "?"}
            </span>
          </div>
        )}
      </div>

      {/* Schema Linter Status Banner */}
      {analysis && (
        <div
          className={`border-b px-4 py-2 text-xs ${
            !analysis.valid
              ? "border-red-500/25 bg-red-500/8 text-red-900 dark:text-red-200"
              : analysis.warning_count > 0 || analysis.info_count > 0
                ? "border-amber-500/25 bg-amber-500/8 text-amber-900 dark:text-amber-200"
                : "border-[#E5E7EB] bg-[#FAFAFA] text-[#111827] dark:border-[#262930] dark:bg-[#13151A] dark:text-[#F3F4F6]"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-medium">
              {!analysis.valid ? (
                <AlertCircle
                  className="h-3.5 w-3.5 shrink-0 text-red-600 dark:text-red-400"
                  strokeWidth={1.75}
                />
              ) : analysis.warning_count > 0 || analysis.info_count > 0 ? (
                <AlertTriangle
                  className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400"
                  strokeWidth={1.75}
                />
              ) : (
                <CheckCircle2
                  className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                  strokeWidth={1.75}
                />
              )}
              <span>
                {isValidating
                  ? "Validating schema..."
                  : analysis.valid
                    ? "SV-COMP 2.0 Schema Valid"
                    : "Schema Validation Failed"}
              </span>
              <span className="font-mono text-[11px] tabular-nums text-[#6B7280] dark:text-[#9CA3AF]">
                ({analysis.error_count} errors, {analysis.warning_count} warnings,{" "}
                {analysis.info_count} hints)
              </span>
            </div>

            {analysis.issues.length > 0 && (
              <button
                type="button"
                onClick={() => setShowDiagnostics((v) => !v)}
                className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium hover:bg-black/5 dark:hover:bg-white/10 ${focusRing}`}
              >
                {showDiagnostics ? "Hide" : "Show"} Details
                {showDiagnostics ? (
                  <ChevronUp className="h-3.5 w-3.5" strokeWidth={1.75} />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.75} />
                )}
              </button>
            )}
          </div>

          {showDiagnostics && analysis.issues.length > 0 && (
            <div className="mt-2 max-h-32 space-y-1 overflow-auto pr-1">
              {analysis.issues.map((issue, idx) => (
                <button
                  key={`${issue.code}-${idx}`}
                  type="button"
                  onClick={() => handleIssueClick(issue)}
                  className={`flex w-full items-start gap-2 rounded-md border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-left text-[11px] transition-colors hover:border-[#D1D5DB] dark:border-[#262930] dark:bg-[#16181D] dark:hover:border-[#363B45] ${focusRing}`}
                >
                  {issue.severity === "error" ? (
                    <AlertCircle
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600 dark:text-red-400"
                      strokeWidth={1.75}
                    />
                  ) : issue.severity === "warning" ? (
                    <AlertTriangle
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400"
                      strokeWidth={1.75}
                    />
                  ) : (
                    <Info
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400"
                      strokeWidth={1.75}
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 font-mono font-semibold text-[#111827] dark:text-[#F3F4F6]">
                      <span>{issue.code}</span>
                      {issue.yaml_line && (
                        <span className="rounded border border-[#E5E7EB] bg-[#F4F4F5] px-1 text-[10px] tabular-nums dark:border-[#262930] dark:bg-[#111318]">
                          yaml:{issue.yaml_line}
                        </span>
                      )}
                      {issue.c_line && (
                        <span className="rounded border border-[#E5E7EB] bg-[#F4F4F5] px-1 text-[10px] tabular-nums dark:border-[#262930] dark:bg-[#111318]">
                          c:{issue.c_line}
                        </span>
                      )}
                    </div>
                    <p className="max-w-prose text-[#4B5563] dark:text-[#9CA3AF]">
                      {issue.message}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab Body */}
      {activeTab === "timeline" ? (
        <div className="flex-1 overflow-auto">
          {allItems.length === 0 ? (
            <div className="m-4 flex h-44 flex-col items-center justify-center rounded-md border border-dashed border-[#D1D5DB] p-6 text-center text-xs text-[#6B7280] dark:border-[#262930] dark:text-[#9CA3AF]">
              <p className="font-medium text-[#111827] dark:text-[#F3F4F6]">
                No invariants or waypoints parsed
              </p>
              <p className="mt-1 max-w-prose">
                Edit the Witness 2.0 document in Raw YAML Editor or select a loop header in the C source pane to synthesize a candidate invariant.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#E5E7EB] dark:divide-[#262930]">
              {allItems.map((item, idx) => {
                const isSelected = item.id === selectedItemId;
                const isInv = item.kind === "invariant";
                const isTarget = item.item_type === "target";

                return (
                  <div
                    key={item.id}
                    ref={(el) => {
                      rowRefs.current[item.id] = el;
                    }}
                    tabIndex={0}
                    role="button"
                    onClick={() => onSelectItem(item)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onSelectItem(item);
                      }
                    }}
                    className={`cursor-pointer border-l-2 p-4 text-left transition-colors ${focusRing} ${
                      isSelected
                        ? "border-l-blue-600 bg-blue-600/[0.06] dark:border-l-blue-500 dark:bg-blue-500/[0.08]"
                        : item.is_weak
                          ? "border-l-amber-500 bg-amber-500/[0.04] hover:bg-amber-500/[0.08]"
                          : isTarget
                            ? "border-l-red-600 bg-red-600/[0.04] hover:bg-red-600/[0.08]"
                            : "border-l-transparent hover:bg-[#FAFAFA] dark:hover:bg-[#1B1E24]"
                    }`}
                  >
                    {/* Step Row Header */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold tabular-nums text-[#6B7280] dark:text-[#9CA3AF]">
                          {String(idx + 1).padStart(2, "0")}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                            isInv
                              ? item.is_weak
                                ? "border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                                : "border-emerald-600/30 bg-emerald-600/10 text-emerald-800 dark:text-emerald-300"
                              : isTarget
                                ? "border-red-600/35 bg-red-600/10 text-red-800 dark:text-red-300"
                                : "border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-300"
                          }`}
                        >
                          {isTarget ? (
                            <Target className="h-3 w-3" strokeWidth={1.75} />
                          ) : isInv ? (
                            <CheckCircle2 className="h-3 w-3" strokeWidth={1.75} />
                          ) : (
                            <GitBranch className="h-3 w-3" strokeWidth={1.75} />
                          )}
                          {item.item_type}
                        </span>
                        {item.action && (
                          <span className="rounded-md border border-[#E5E7EB] bg-[#F4F4F5] px-1.5 py-0.5 font-mono text-[10px] text-[#4B5563] dark:border-[#262930] dark:bg-[#111318] dark:text-[#9CA3AF]">
                            {item.action}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums text-[#6B7280] dark:text-[#9CA3AF]">
                        {item.location.function && <span>{item.location.function}()</span>}
                        {item.location.line != null && (
                          <span className="rounded-md border border-[#E5E7EB] bg-[#F4F4F5] px-1.5 py-0.5 font-medium text-[#111827] dark:border-[#262930] dark:bg-[#111318] dark:text-[#F3F4F6]">
                            L{item.location.line}
                            {item.location.column ? `:${item.location.column}` : ""}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Expression Block */}
                    {item.value && (
                      <div className="mt-2.5 rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-2 font-mono text-xs text-[#111827] dark:border-[#262930] dark:bg-[#0F1115] dark:text-[#E5E7EB]">
                        <div className="mb-1 flex items-center justify-between text-[10px] uppercase tracking-wider text-[#6B7280] dark:text-[#9CA3AF]">
                          <span>{item.format || "c_expression"}</span>
                          {item.yaml_line && (
                            <span className="tabular-nums">YAML :{item.yaml_line}</span>
                          )}
                        </div>
                        <code className="break-words">{item.value}</code>
                      </div>
                    )}

                    {/* Explanation */}
                    <p className="mt-2 max-w-prose text-xs leading-relaxed text-[#4B5563] dark:text-[#9CA3AF]">
                      {item.explanation}
                    </p>

                    {/* Weak Invariant Alert + Repair Action */}
                    {item.is_weak && (
                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2">
                        <div className="flex items-center gap-2 text-[11px] text-amber-900 dark:text-amber-200">
                          <AlertTriangle
                            className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400"
                            strokeWidth={1.75}
                          />
                          <span className="max-w-prose">{item.weakness_reason}</span>
                        </div>
                        {item.location.line != null && (
                          <button
                            type="button"
                            disabled={isRepairingLine === item.location.line}
                            onClick={(e) => {
                              e.stopPropagation();
                              onRequestRepair(
                                item.location.line!,
                                item.value,
                                item.location.function
                              );
                            }}
                            className={`inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-2.5 py-1 text-[11px] font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50 dark:hover:bg-blue-500 ${focusRing}`}
                          >
                            <Wrench className="h-3 w-3" strokeWidth={1.75} />
                            {isRepairingLine === item.location.line
                              ? "Synthesizing"
                              : "Suggest / Repair Invariant with LLM"}
                          </button>
                        )}
                      </div>
                    )}

                    {/* Secondary refine button on regular loop invariants */}
                    {isInv &&
                      !item.is_weak &&
                      item.item_type === "loop_invariant" &&
                      item.location.line != null && (
                        <div className="mt-2 flex justify-end">
                          <button
                            type="button"
                            disabled={isRepairingLine === item.location.line}
                            onClick={(e) => {
                              e.stopPropagation();
                              onRequestRepair(
                                item.location.line!,
                                item.value,
                                item.location.function
                              );
                            }}
                            className={`inline-flex items-center gap-1.5 rounded-md border border-[#E5E7EB] bg-white px-2.5 py-1 text-[11px] font-medium text-[#374151] transition-colors hover:border-[#D1D5DB] hover:bg-[#F9FAFB] dark:border-[#262930] dark:bg-[#16181D] dark:text-[#D1D5DB] dark:hover:border-[#363B45] dark:hover:bg-[#1E2128] ${focusRing}`}
                          >
                            <Wrench className="h-3 w-3" strokeWidth={1.75} />
                            Refine Invariant
                          </button>
                        </div>
                      )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="relative flex flex-1 flex-col overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#E5E7EB] bg-[#FAFAFA] px-4 py-1.5 text-[11px] text-[#6B7280] dark:border-[#262930] dark:bg-[#111318] dark:text-[#9CA3AF]">
            <span>Witness 2.0 YAML — live schema validation</span>
            <button
              type="button"
              onClick={handleCopyYaml}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/10 ${focusRing}`}
            >
              {copiedYaml ? (
                <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" strokeWidth={1.75} />
              ) : (
                <Copy className="h-3 w-3" strokeWidth={1.75} />
              )}
              {copiedYaml ? "Copied" : "Copy YAML"}
            </button>
          </div>
          <div className="flex-1 overflow-auto">
            <CodeMirror
              ref={editorRef}
              value={witnessYaml}
              height="100%"
              extensions={yamlExtensions}
              theme={darkMode ? oneDark : "light"}
              onChange={(val) => onChangeYaml(val)}
              basicSetup={{
                lineNumbers: true,
                highlightActiveLineGutter: true,
                foldGutter: true,
              }}
              className="h-full text-[13px]"
            />
          </div>
        </div>
      )}
    </section>
  );
}
