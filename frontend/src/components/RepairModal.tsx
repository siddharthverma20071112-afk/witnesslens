"use client";

import React, { useState } from "react";
import { Check, Copy, X } from "lucide-react";
import type { RepairInvariantResponse } from "@/types/witness";

interface RepairModalProps {
  result: RepairInvariantResponse | null;
  targetLine: number | null;
  previousInvariant: string | null;
  onClose: () => void;
  onApplyWitness: (updatedYaml: string) => void;
}

export function RepairModal({
  result,
  targetLine,
  previousInvariant,
  onClose,
  onApplyWitness,
}: RepairModalProps) {
  const [copiedSnippet, setCopiedSnippet] = useState(false);

  if (!result) return null;

  const handleCopy = async () => {
    await navigator.clipboard.writeText(result.yaml_snippet);
    setCopiedSnippet(true);
    setTimeout(() => setCopiedSnippet(false), 1500);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Loop-Invariant Synthesis"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded border border-[#d0d7de] bg-white shadow-lg dark:border-[#30363d] dark:bg-[#0d1117]">
        <div className="flex items-center justify-between border-b border-[#d0d7de] bg-[#f6f8fa] px-4 py-3 dark:border-[#30363d] dark:bg-[#161b22]">
          <div>
            <h2 className="text-sm font-semibold text-[#1f2328] dark:text-[#e6edf3]">
              Candidate Loop Invariant {targetLine ? `(Line ${targetLine})` : ""}
            </h2>
            <p className="text-[11px] text-[#656d76] dark:text-[#8b949e]">
              Source: <code className="font-mono">{result.provider_used}</code> &middot;{" "}
              {result.lint_result.valid ? "Valid Witness 2.0" : "Needs review"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded p-1 text-[#656d76] hover:bg-black/5 dark:text-[#8b949e] dark:hover:bg-white/10"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        <div className="space-y-4 overflow-auto p-4 text-xs">
          {previousInvariant && (
            <div>
              <div className="mb-1 font-medium text-[#656d76] dark:text-[#8b949e]">
                Previous invariant
              </div>
              <pre className="whitespace-pre-wrap rounded border border-[#d0d7de] bg-[#fff8c5]/60 p-2.5 font-mono text-[#1f2328] dark:border-[#30363d] dark:bg-[#d29922]/15 dark:text-[#e6edf3]">
                <code className="break-words">{previousInvariant}</code>
              </pre>
            </div>
          )}

          <div>
            <div className="mb-1 font-medium text-[#1f2328] dark:text-[#e6edf3]">
              Suggested expression ({result.format})
            </div>
            <pre className="whitespace-pre-wrap rounded border border-[#1a7f37]/35 bg-[#dafbe1]/60 p-3 font-mono text-[13px] font-semibold text-[#1f2328] dark:border-[#3fb950]/40 dark:bg-[#2ea043]/15 dark:text-[#e6edf3]">
              <code className="break-words">{result.c_expression}</code>
            </pre>
          </div>

          <div>
            <div className="mb-1 font-medium text-[#1f2328] dark:text-[#e6edf3]">
              Justification
            </div>
            <p className="max-w-prose rounded border border-[#d0d7de] bg-[#f6f8fa] p-3 leading-relaxed text-[#1f2328] dark:border-[#30363d] dark:bg-[#161b22] dark:text-[#e6edf3]">
              {result.explanation}
            </p>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="font-medium text-[#1f2328] dark:text-[#e6edf3]">
                Witness 2.0 YAML snippet
              </span>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium text-[#0969da] hover:underline dark:text-[#58a6ff]"
              >
                {copiedSnippet ? <Check className="h-3 w-3" strokeWidth={1.75} /> : <Copy className="h-3 w-3" strokeWidth={1.75} />}
                {copiedSnippet ? "Copied" : "Copy"}
              </button>
            </div>
            <pre className="overflow-auto rounded border border-[#d0d7de] bg-[#f6f8fa] p-3 font-mono text-xs text-[#1f2328] dark:border-[#30363d] dark:bg-[#161b22] dark:text-[#e6edf3]">
              {result.yaml_snippet}
            </pre>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#d0d7de] bg-[#f6f8fa] px-4 py-3 dark:border-[#30363d] dark:bg-[#161b22]">
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-[#d0d7de] bg-white px-3 py-1.5 text-xs font-medium text-[#1f2328] hover:bg-[#f6f8fa] dark:border-[#30363d] dark:bg-[#21262d] dark:text-[#e6edf3]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onApplyWitness(result.updated_witness_yaml);
              onClose();
            }}
            className="rounded bg-[#0969da] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#0550ae] dark:bg-[#1f6feb] dark:hover:bg-[#388bfd]"
          >
            Apply to Witness YAML
          </button>
        </div>
      </div>
    </div>
  );
}
