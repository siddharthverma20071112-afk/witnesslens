"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import CodeMirror, { type ReactCodeMirrorRef } from "@uiw/react-codemirror";
import { yaml } from "@codemirror/lang-yaml";
import { oneDark } from "@codemirror/theme-one-dark";
import { EditorView } from "@codemirror/view";
import { AlertCircle, AlertTriangle, Check, CheckCircle2, Copy } from "lucide-react";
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
      const targetLine = Math.max(1, Math.min(highlightedYamlLine, view.state.doc.lines));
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
    <section className="flex h-full flex-col overflow-hidden rounded border border-[#d0d7de] bg-white dark:border-[#30363d] dark:bg-[#0d1117]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#d0d7de] bg-[#f6f8fa] px-3 dark:border-[#30363d] dark:bg-[#161b22]">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => setActiveTab("timeline")}
            className={`border-b-2 py-2 text-xs font-medium focus-visible:outline-none ${
              activeTab === "timeline"
                ? "border-[#0969da] text-[#1f2328] dark:border-[#58a6ff] dark:text-[#e6edf3]"
                : "border-transparent text-[#656d76] hover:text-[#1f2328] dark:text-[#8b949e] dark:hover:text-[#e6edf3]"
            }`}
          >
            Timeline <span className="tabular-nums">({allItems.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("yaml")}
            className={`border-b-2 py-2 text-xs font-medium focus-visible:outline-none ${
              activeTab === "yaml"
                ? "border-[#0969da] text-[#1f2328] dark:border-[#58a6ff] dark:text-[#e6edf3]"
                : "border-transparent text-[#656d76] hover:text-[#1f2328] dark:text-[#8b949e] dark:hover:text-[#e6edf3]"
            }`}
          >
            Raw YAML
          </button>
        </div>

        {primaryEntry && (
          <div className="flex flex-wrap items-center gap-2 py-1.5 font-mono text-[11px] text-[#656d76] dark:text-[#8b949e]">
            <span>{primaryEntry.entry_type}</span>
            {primaryEntry.metadata.producer?.name && (
              <span>
                &middot; {primaryEntry.metadata.producer.name} {primaryEntry.metadata.producer.version || ""}
              </span>
            )}
            <span className="tabular-nums">
              &middot; v{primaryEntry.metadata.format_version || "?"}
            </span>
          </div>
        )}
      </div>

      {analysis && (
        <div className="border-b border-[#d0d7de] bg-[#f6f8fa]/60 px-3 py-2 text-xs dark:border-[#30363d] dark:bg-[#161b22]/60">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-medium">
              {!analysis.valid ? (
                <AlertCircle className="h-3.5 w-3.5 text-[#cf222e] dark:text-[#f85149]" strokeWidth={1.75} />
              ) : analysis.warning_count > 0 || analysis.info_count > 0 ? (
                <AlertTriangle className="h-3.5 w-3.5 text-[#9a6700] dark:text-[#d29922]" strokeWidth={1.75} />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5 text-[#1a7f37] dark:text-[#3fb950]" strokeWidth={1.75} />
              )}
              <span>
                {isValidating
                  ? "Validating..."
                  : analysis.valid
                    ? "SV-COMP 2.0 Schema Valid"
                    : "Schema Validation Failed"}
              </span>
              <span className="font-mono text-[11px] tabular-nums text-[#656d76] dark:text-[#8b949e]">
                {analysis.error_count} errors, {analysis.warning_count} warnings, {analysis.info_count} hints
              </span>
            </div>

            {analysis.issues.length > 0 && (
              <button
                type="button"
                onClick={() => setShowDiagnostics((v) => !v)}
                className="text-[11px] font-medium text-[#0969da] hover:underline dark:text-[#58a6ff]"
              >
                {showDiagnostics ? "Hide details" : "Show details"}
              </button>
            )}
          </div>

          {showDiagnostics && analysis.issues.length > 0 && (
            <ul className="mt-2 max-h-28 space-y-1 overflow-auto border-t border-[#d0d7de] pt-2 dark:border-[#30363d]">
              {analysis.issues.map((issue, idx) => (
                <li key={`${issue.code}-${idx}`}>
                  <button
                    type="button"
                    onClick={() => handleIssueClick(issue)}
                    className="flex w-full items-baseline gap-2 text-left text-[11px] hover:underline"
                  >
                    <span className="font-mono font-semibold uppercase text-[#1f2328] dark:text-[#e6edf3]">
                      [{issue.severity}]
                    </span>
                    <span className="font-mono text-[#656d76] dark:text-[#8b949e]">
                      {issue.code}
                      {issue.yaml_line ? ` (yaml:${issue.yaml_line}` : ""}
                      {issue.c_line ? `${issue.yaml_line ? ", " : " ("}c:${issue.c_line}` : ""}
                      {issue.yaml_line || issue.c_line ? ")" : ""}
                    </span>
                    <span className="text-[#1f2328] dark:text-[#e6edf3]">{issue.message}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {activeTab === "timeline" ? (
        <div className="flex-1 overflow-auto">
          {allItems.length === 0 ? (
            <div className="p-6 text-center text-xs text-[#656d76] dark:text-[#8b949e]">
              No invariants or waypoints parsed. Edit YAML or click a loop line in the source pane.
            </div>
          ) : (
            <div className="divide-y divide-[#d0d7de] dark:divide-[#30363d]">
              {allItems.map((item, idx) => {
                const isSelected = item.id === selectedItemId;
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
                    className={`cursor-pointer border-l-2 px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0969da] ${
                      isSelected
                        ? "border-l-[#0969da] bg-[#ddf4ff]/50 dark:border-l-[#58a6ff] dark:bg-[#388bfd]/10"
                        : "border-l-transparent hover:bg-[#f6f8fa] dark:hover:bg-[#161b22]"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[#656d76] tabular-nums dark:text-[#8b949e]">
                          {idx + 1}.
                        </span>
                        <span className="font-mono font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                          {item.item_type}
                        </span>
                        {item.action && (
                          <span className="font-mono text-[11px] text-[#656d76] dark:text-[#8b949e]">
                            [{item.action}]
                          </span>
                        )}
                        {item.is_weak && (
                          <span className="rounded border border-[#9a6700]/40 bg-[#fff8c5] px-1.5 py-0.5 text-[10px] font-medium text-[#7d4e00] dark:border-[#d29922]/40 dark:bg-[#d29922]/20 dark:text-[#e3b341]">
                            weak
                          </span>
                        )}
                      </div>

                      <div className="font-mono text-[11px] tabular-nums text-[#656d76] dark:text-[#8b949e]">
                        {item.location.function ? `${item.location.function}() ` : ""}
                        {item.location.line != null &&
                          `line ${item.location.line}${item.location.column ? `:${item.location.column}` : ""}`}
                        {item.yaml_line ? ` · yaml:${item.yaml_line}` : ""}
                      </div>
                    </div>

                    {item.value && (
                      <pre className="mt-2 whitespace-pre-wrap rounded border border-[#d0d7de] bg-[#f6f8fa] px-2.5 py-1.5 font-mono text-xs text-[#1f2328] dark:border-[#30363d] dark:bg-[#161b22] dark:text-[#e6edf3]">
                        <code className="break-words">{item.value}</code>
                      </pre>
                    )}

                    <p className="mt-1.5 max-w-prose text-xs text-[#656d76] dark:text-[#8b949e]">
                      {item.explanation}
                    </p>

                    {item.is_weak && item.location.line != null && (
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded border border-[#9a6700]/35 bg-[#fff8c5]/70 px-2.5 py-1.5 text-[11px] text-[#7d4e00] dark:border-[#d29922]/35 dark:bg-[#d29922]/15 dark:text-[#e3b341]">
                        <span className="max-w-prose">{item.weakness_reason}</span>
                        <button
                          type="button"
                          disabled={isRepairingLine === item.location.line}
                          onClick={(e) => {
                            e.stopPropagation();
                            onRequestRepair(item.location.line!, item.value, item.location.function);
                          }}
                          className="rounded bg-[#0969da] px-2.5 py-1 font-medium text-white hover:bg-[#0550ae] disabled:opacity-50"
                        >
                          {isRepairingLine === item.location.line
                            ? "Synthesizing..."
                            : "Suggest / Repair Invariant"}
                        </button>
                      </div>
                    )}

                    {item.kind === "invariant" &&
                      !item.is_weak &&
                      item.item_type === "loop_invariant" &&
                      item.location.line != null && (
                        <div className="mt-2">
                          <button
                            type="button"
                            disabled={isRepairingLine === item.location.line}
                            onClick={(e) => {
                              e.stopPropagation();
                              onRequestRepair(item.location.line!, item.value, item.location.function);
                            }}
                            className="text-[11px] font-medium text-[#0969da] hover:underline dark:text-[#58a6ff]"
                          >
                            Suggest stronger invariant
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
        <div className="flex flex-1 flex-col overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#d0d7de] bg-[#f6f8fa] px-3 py-1.5 text-[11px] text-[#656d76] dark:border-[#30363d] dark:bg-[#161b22] dark:text-[#8b949e]">
            <span>Witness 2.0 YAML (validates on edit)</span>
            <button
              type="button"
              onClick={handleCopyYaml}
              className="inline-flex items-center gap-1 rounded px-2 py-0.5 font-medium hover:bg-black/5 dark:hover:bg-white/10"
            >
              {copiedYaml ? (
                <Check className="h-3 w-3 text-[#1a7f37] dark:text-[#3fb950]" strokeWidth={1.75} />
              ) : (
                <Copy className="h-3 w-3" strokeWidth={1.75} />
              )}
              {copiedYaml ? "Copied" : "Copy"}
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
