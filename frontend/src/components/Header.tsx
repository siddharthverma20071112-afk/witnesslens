"use client";

import React from "react";
import {
  BookOpen,
  Download,
  FileCode2,
  Moon,
  ShieldCheck,
  Sun,
  Upload,
} from "lucide-react";
import type { SampleSummary } from "@/types/witness";

interface HeaderProps {
  samples: SampleSummary[];
  selectedSampleId: string;
  onSelectSample: (id: string) => void;
  onOpenUpload: () => void;
  onDownloadWitness: () => void;
  canDownload: boolean;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  customLabel: string | null;
}

const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1 dark:focus-visible:ring-offset-[#16181D]";

export function Header({
  samples,
  selectedSampleId,
  onSelectSample,
  onOpenUpload,
  onDownloadWitness,
  canDownload,
  darkMode,
  onToggleDarkMode,
  customLabel,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-[#E5E7EB] bg-white dark:border-[#262930] dark:bg-[#16181D]">
      <div className="mx-auto flex max-w-[1800px] flex-wrap items-center justify-between gap-4 px-4 py-2.5 sm:px-6">
        {/* Brand */}
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-md border border-[#E5E7EB] bg-[#F4F4F5] text-[#111827] dark:border-[#2E323B] dark:bg-[#1E2128] dark:text-[#F3F4F6]">
            <ShieldCheck className="h-4 w-4" strokeWidth={1.75} />
          </div>
          <div className="flex items-baseline gap-2.5">
            <h1 className="text-[15px] font-semibold tracking-[-0.02em] text-[#111827] dark:text-[#F3F4F6]">
              WitnessLens
            </h1>
            <span className="rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[#6B7280] dark:border-[#262930] dark:bg-[#0F1115] dark:text-[#9CA3AF]">
              SV-COMP 2.0
            </span>
          </div>
        </div>

        {/* Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 rounded-md border border-[#E5E7EB] bg-[#FAFAFA] px-2.5 py-1.5 transition-colors focus-within:border-blue-600 dark:border-[#262930] dark:bg-[#0F1115] dark:focus-within:border-blue-500">
            <FileCode2
              className="h-3.5 w-3.5 shrink-0 text-[#6B7280] dark:text-[#9CA3AF]"
              strokeWidth={1.75}
            />
            <label htmlFor="sample-select" className="sr-only">
              Select Benchmark Sample
            </label>
            <select
              id="sample-select"
              value={customLabel ? "__custom__" : selectedSampleId}
              onChange={(e) => {
                if (e.target.value !== "__custom__") {
                  onSelectSample(e.target.value);
                }
              }}
              className="bg-transparent text-xs font-medium text-[#111827] outline-none dark:text-[#F3F4F6]"
            >
              {customLabel && (
                <option value="__custom__" className="bg-white dark:bg-[#16181D]">
                  Custom: {customLabel}
                </option>
              )}
              {samples.map((s) => (
                <option key={s.id} value={s.id} className="bg-white dark:bg-[#16181D]">
                  {s.title}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={onOpenUpload}
            className={`inline-flex items-center gap-1.5 rounded-md border border-[#E5E7EB] bg-white px-3 py-1.5 text-xs font-medium text-[#374151] transition-colors hover:border-[#D1D5DB] hover:bg-[#F9FAFB] dark:border-[#262930] dark:bg-[#16181D] dark:text-[#D1D5DB] dark:hover:border-[#363B45] dark:hover:bg-[#1D2027] ${focusRing}`}
          >
            <Upload className="h-3.5 w-3.5" strokeWidth={1.75} />
            Upload Files
          </button>

          <button
            type="button"
            onClick={onDownloadWitness}
            disabled={!canDownload}
            title={
              canDownload
                ? "Download schema-validated witness.yml"
                : "Resolve YAML schema errors before exporting"
            }
            className={`inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-45 dark:hover:bg-blue-500 ${focusRing}`}
          >
            <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
            Export witness.yml
          </button>

          <a
            href="https://gitlab.com/sosy-lab/benchmarking/sv-witnesses"
            target="_blank"
            rel="noopener noreferrer"
            className={`inline-flex items-center gap-1.5 rounded-md border border-[#E5E7EB] bg-white px-2.5 py-1.5 text-xs font-medium text-[#4B5563] transition-colors hover:border-[#D1D5DB] hover:bg-[#F9FAFB] dark:border-[#262930] dark:bg-[#16181D] dark:text-[#9CA3AF] dark:hover:border-[#363B45] dark:hover:bg-[#1D2027] ${focusRing}`}
            title="SoSy-Lab SV-COMP Witness 2.0 Specification"
          >
            <BookOpen className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span className="hidden md:inline">Spec Docs</span>
          </a>

          <button
            type="button"
            onClick={onToggleDarkMode}
            aria-label="Toggle color theme"
            className={`inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#E5E7EB] bg-white text-[#4B5563] transition-colors hover:border-[#D1D5DB] hover:bg-[#F9FAFB] dark:border-[#262930] dark:bg-[#16181D] dark:text-[#9CA3AF] dark:hover:border-[#363B45] dark:hover:bg-[#1D2027] ${focusRing}`}
          >
            {darkMode ? (
              <Sun className="h-3.5 w-3.5" strokeWidth={1.75} />
            ) : (
              <Moon className="h-3.5 w-3.5" strokeWidth={1.75} />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
