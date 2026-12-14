"use client";

import React, { useState } from "react";
import { X } from "lucide-react";

interface UploadModalProps {
  open: boolean;
  onClose: () => void;
  initialC: string;
  initialYaml: string;
  initialFileName: string;
  onApply: (cCode: string, witnessYaml: string, fileName: string) => void;
}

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
      aria-label="Load C Source and Witness YAML"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded border border-[#d0d7de] bg-white shadow-lg dark:border-[#30363d] dark:bg-[#0d1117]">
        <div className="flex items-center justify-between border-b border-[#d0d7de] bg-[#f6f8fa] px-4 py-3 dark:border-[#30363d] dark:bg-[#161b22]">
          <h2 className="text-sm font-semibold text-[#1f2328] dark:text-[#e6edf3]">
            Load C Source &amp; Witness 2.0 YAML
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded p-1 text-[#656d76] hover:bg-black/5 dark:text-[#8b949e] dark:hover:bg-white/10"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        <div className="grid flex-1 gap-4 overflow-auto p-4 md:grid-cols-2">
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <label htmlFor="upload-c-filename" className="text-xs font-medium text-[#1f2328] dark:text-[#e6edf3]">
                C Source (.c)
              </label>
              <label className="cursor-pointer rounded border border-[#d0d7de] bg-[#f6f8fa] px-2 py-0.5 text-[11px] font-medium text-[#1f2328] hover:bg-[#eaeef2] dark:border-[#30363d] dark:bg-[#21262d] dark:text-[#e6edf3]">
                Browse .c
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
              className="rounded border border-[#d0d7de] bg-white px-2.5 py-1 font-mono text-xs text-[#1f2328] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0969da] dark:border-[#30363d] dark:bg-[#161b22] dark:text-[#e6edf3]"
            />
            <textarea
              value={cCode}
              onChange={(e) => setCCode(e.target.value)}
              rows={14}
              placeholder="Paste C source code..."
              className="flex-1 rounded border border-[#d0d7de] bg-white p-2.5 font-mono text-xs text-[#1f2328] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0969da] dark:border-[#30363d] dark:bg-[#161b22] dark:text-[#e6edf3]"
            />
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <label htmlFor="upload-witness-yaml" className="text-xs font-medium text-[#1f2328] dark:text-[#e6edf3]">
                SV-COMP Witness 2.0 (.yml)
              </label>
              <label className="cursor-pointer rounded border border-[#d0d7de] bg-[#f6f8fa] px-2 py-0.5 text-[11px] font-medium text-[#1f2328] hover:bg-[#eaeef2] dark:border-[#30363d] dark:bg-[#21262d] dark:text-[#e6edf3]">
                Browse .yml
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
              className="flex-1 rounded border border-[#d0d7de] bg-white p-2.5 font-mono text-xs text-[#1f2328] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0969da] dark:border-[#30363d] dark:bg-[#161b22] dark:text-[#e6edf3]"
            />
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
              onApply(cCode, witnessYaml, fileName || "program.c");
              onClose();
            }}
            className="rounded bg-[#0969da] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#0550ae] dark:bg-[#1f6feb] dark:hover:bg-[#388bfd]"
          >
            Load &amp; Validate
          </button>
        </div>
      </div>
    </div>
  );
}
