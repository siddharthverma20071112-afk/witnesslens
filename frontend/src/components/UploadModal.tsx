"use client";

import React, { useState } from "react";
import { FileUp, X } from "lucide-react";

interface UploadModalProps {
  open: boolean;
  onClose: () => void;
  initialC: string;
  initialYaml: string;
  initialFileName: string;
  onApply: (cCode: string, witnessYaml: string, fileName: string) => void;
}

const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1 dark:focus-visible:ring-offset-[#16181D]";

export function UploadModal({
  open,
  onClose,
  initialC,
  initialYaml,
  initialFileName,
  onApply,
}: UploadModalProps) {
  const [cCode, setCCode] = useState(initialC);
  const [witnessYaml, setWitnessYaml] = useState(initialYaml);
  const [fileName, setFileName] = useState(initialFileName);

  if (!open) return null;

  const handleFileRead = (
    e: React.ChangeEvent<HTMLInputElement>,
    target: "c" | "yml"
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === "string" ? reader.result : "";
      if (target === "c") {
        setCCode(text);
        setFileName(file.name);
      } else {
        setWitnessYaml(text);
      }
    };
    reader.readAsText(file);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Upload C Program and Witness YAML"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-[#E5E7EB] bg-white shadow-xl dark:border-[#262930] dark:bg-[#16181D]">
        <div className="flex items-center justify-between border-b border-[#E5E7EB] bg-[#F4F4F5] px-5 py-3 dark:border-[#262930] dark:bg-[#111318]">
          <div className="flex items-center gap-2.5">
            <FileUp className="h-4 w-4 text-[#6B7280] dark:text-[#9CA3AF]" strokeWidth={1.75} />
            <h2 className="text-sm font-semibold tracking-[-0.01em] text-[#111827] dark:text-[#F3F4F6]">
              Load C Source &amp; Witness 2.0 YAML
            </h2>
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

        <div className="grid flex-1 gap-4 overflow-auto p-5 md:grid-cols-2">
          {/* C Input */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <label
                htmlFor="upload-c-filename"
                className="text-xs font-semibold text-[#374151] dark:text-[#D1D5DB]"
              >
                C Source (.c)
              </label>
              <label
                tabIndex={0}
                className={`cursor-pointer rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-2.5 py-1 text-[11px] font-medium text-[#374151] transition-colors hover:border-[#D1D5DB] hover:bg-[#F4F4F5] dark:border-[#262930] dark:bg-[#0F1115] dark:text-[#D1D5DB] dark:hover:border-[#363B45] ${focusRing}`}
              >
                Choose .c file
                <input
                  type="file"
                  accept=".c,.h,.i"
                  className="hidden"
                  onChange={(e) => handleFileRead(e, "c")}
                />
              </label>
            </div>
            <input
              id="upload-c-filename"
              type="text"
              value={fileName}
              onChange={(e) => setFileName(e.target.value)}
              placeholder="program.c"
              className={`rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-3 py-1.5 font-mono text-xs text-[#111827] transition-colors dark:border-[#262930] dark:bg-[#0F1115] dark:text-[#F3F4F6] ${focusRing}`}
            />
            <textarea
              value={cCode}
              onChange={(e) => setCCode(e.target.value)}
              rows={14}
              placeholder="Paste C source code..."
              className={`flex-1 rounded-md border border-[#E5E7EB] bg-[#FAFAFA] p-3 font-mono text-xs text-[#111827] transition-colors dark:border-[#262930] dark:bg-[#0F1115] dark:text-[#F3F4F6] ${focusRing}`}
            />
          </div>

          {/* YAML Input */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <label
                htmlFor="upload-witness-yaml"
                className="text-xs font-semibold text-[#374151] dark:text-[#D1D5DB]"
              >
                SV-COMP Witness 2.0 (.yml / .yaml)
              </label>
              <label
                tabIndex={0}
                className={`cursor-pointer rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-2.5 py-1 text-[11px] font-medium text-[#374151] transition-colors hover:border-[#D1D5DB] hover:bg-[#F4F4F5] dark:border-[#262930] dark:bg-[#0F1115] dark:text-[#D1D5DB] dark:hover:border-[#363B45] ${focusRing}`}
              >
                Choose .yml file
                <input
                  type="file"
                  accept=".yml,.yaml"
                  className="hidden"
                  onChange={(e) => handleFileRead(e, "yml")}
                />
              </label>
            </div>
            <textarea
              id="upload-witness-yaml"
              value={witnessYaml}
              onChange={(e) => setWitnessYaml(e.target.value)}
              rows={16}
              placeholder="Paste SV-COMP Witness 2.0 YAML..."
              className={`flex-1 rounded-md border border-[#E5E7EB] bg-[#FAFAFA] p-3 font-mono text-xs text-[#111827] transition-colors dark:border-[#262930] dark:bg-[#0F1115] dark:text-[#F3F4F6] ${focusRing}`}
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#E5E7EB] bg-[#F4F4F5] px-5 py-3 dark:border-[#262930] dark:bg-[#111318]">
          <button
            type="button"
            onClick={onClose}
            className={`rounded-md border border-[#E5E7EB] bg-white px-3.5 py-1.5 text-xs font-medium text-[#374151] transition-colors hover:border-[#D1D5DB] hover:bg-[#F9FAFB] dark:border-[#262930] dark:bg-[#16181D] dark:text-[#D1D5DB] dark:hover:border-[#363B45] dark:hover:bg-[#1D2027] ${focusRing}`}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onApply(cCode, witnessYaml, fileName || "program.c");
              onClose();
            }}
            className={`rounded-md bg-blue-600 px-4 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 dark:hover:bg-blue-500 ${focusRing}`}
          >
            Load &amp; Validate
          </button>
        </div>
      </div>
    </div>
  );
}
