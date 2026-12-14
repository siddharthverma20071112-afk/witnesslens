"use client";

import React, { useState } from "react";
import { Check, CheckCircle2, Copy, Wrench, X } from "lucide-react";
import type { RepairInvariantResponse } from "@/types/witness";

interface RepairModalProps {
  result: RepairInvariantResponse | null;
  targetLine: number | null;
  previousInvariant: string | null;
  onClose: () => void;
  onApplyWitness: (updatedYaml: string) => void;
}

const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1 dark:focus-visible:ring-offset-[#16181D]";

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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-lg border border-[#E5E7EB] bg-white shadow-xl dark:border-[#262930] dark:bg-[#16181D]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#E5E7EB] bg-[#F4F4F5] px-5 py-3 dark:border-[#262930] dark:bg-[#111318]">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-md border border-[#E5E7EB] bg-white text-[#111827] dark:border-[#2E323B] dark:bg-[#1E2128] dark:text-[#F3F4F6]">
              <Wrench className="h-4 w-4" strokeWidth={1.75} />
            </div>
            <div>
              <h2 className="text-sm font-semibold tracking-[-0.01em] text-[#111827] dark:text-[#F3F4F6]">
                Loop-Invariant Synthesis{" "}
                {targetLine ? (
                  <span className="font-mono tabular-nums text-[#6B7280] dark:text-[#9CA3AF]">
                    (Line {targetLine})
                  </span>
                ) : (
                  ""
                )}
              </h2>
              <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                Provider: <code className="font-mono">{result.provider_used}</code> &middot;{" "}
                {result.lint_result.valid ? (
                  <span className="font-medium text-emerald-700 dark:text-emerald-400">
                    Schema Validated (2.0)
                  </span>
                ) : (
                  <span className="font-medium text-red-600 dark:text-red-400">
                    Needs Review
                  </span>
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className={`rounded-md p-1.5 text-[#6B7280] transition-colors hover:bg-black/5 hover:text-[#111827] dark:text-[#9CA3AF] dark:hover:bg-white/10 dark:hover:text-[#F3F4F6] ${focusRing}`}
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-4 overflow-auto p-5">
          {previousInvariant && (
            <div className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                Previous Invariant (Weak / Failing)
              </div>
              <code className="mt-1 block break-words font-mono text-xs text-[#111827] dark:text-[#F3F4F6]">
                {previousInvariant}
              </code>
            </div>
          )}

          <div className="rounded-md border border-emerald-600/30 bg-emerald-600/10 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span>Candidate Invariant ({result.format})</span>
            </div>
            <code className="mt-1.5 block break-words font-mono text-[13px] font-semibold text-[#111827] dark:text-[#F3F4F6]">
              {result.c_expression}
            </code>
          </div>

          <div>
            <h3 className="text-xs font-semibold text-[#374151] dark:text-[#D1D5DB]">
              Inductive Justification
            </h3>
            <p className="mt-1.5 max-w-prose rounded-md border border-[#E5E7EB] bg-[#FAFAFA] p-3 text-xs leading-relaxed text-[#4B5563] dark:border-[#262930] dark:bg-[#0F1115] dark:text-[#D1D5DB]">
              {result.explanation}
            </p>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[#374151] dark:text-[#D1D5DB]">
                SV-COMP Witness 2.0 YAML Snippet
              </h3>
              <button
                type="button"
                onClick={handleCopy}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-[#4B5563] transition-colors hover:bg-[#F4F4F5] dark:text-[#9CA3AF] dark:hover:bg-[#1E2128] ${focusRing}`}
              >
                {copiedSnippet ? (
                  <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" strokeWidth={1.75} />
                ) : (
                  <Copy className="h-3 w-3" strokeWidth={1.75} />
                )}
                {copiedSnippet ? "Copied" : "Copy Snippet"}
              </button>
            </div>
            <pre className="overflow-auto rounded-md border border-[#E5E7EB] bg-[#FAFAFA] p-3 font-mono text-xs text-[#111827] dark:border-[#262930] dark:bg-[#0F1115] dark:text-[#E5E7EB]">
              {result.yaml_snippet}
            </pre>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-[#E5E7EB] bg-[#F4F4F5] px-5 py-3 dark:border-[#262930] dark:bg-[#111318]">
          <button
            type="button"
            onClick={onClose}
            className={`rounded-md border border-[#E5E7EB] bg-white px-3.5 py-1.5 text-xs font-medium text-[#374151] transition-colors hover:border-[#D1D5DB] hover:bg-[#F9FAFB] dark:border-[#262930] dark:bg-[#16181D] dark:text-[#D1D5DB] dark:hover:border-[#363B45] dark:hover:bg-[#1D2027] ${focusRing}`}
          >
            Dismiss
          </button>
          <button
            type="button"
            onClick={() => {
              onApplyWitness(result.updated_witness_yaml);
              onClose();
            }}
            className={`inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-4 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 dark:hover:bg-blue-500 ${focusRing}`}
          >
            <Check className="h-3.5 w-3.5" strokeWidth={1.75} />
            Apply to Witness YAML
          </button>
        </div>
      </div>
    </div>
  );
}
