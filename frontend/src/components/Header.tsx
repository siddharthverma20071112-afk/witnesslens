"use client";

import React from "react";
import { Download, Moon, Sun, Upload } from "lucide-react";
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
    <header className="border-b border-[#d0d7de] bg-white dark:border-[#30363d] dark:bg-[#161b22]">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-2.5">
        <div className="flex items-baseline gap-2.5">
          <h1 className="text-base font-semibold tracking-tight text-[#1f2328] dark:text-[#e6edf3]">
            WitnessLens
          </h1>
          <span className="text-xs text-[#656d76] dark:text-[#8b949e]">
            SV-COMP Witness 2.0
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="sample-select" className="sr-only">
            Benchmark sample
          </label>
          <select
            id="sample-select"
            value={customLabel ? "__custom__" : selectedSampleId}
            onChange={(e) => {
              if (e.target.value !== "__custom__") {
                onSelectSample(e.target.value);
              }
            }}
            className="rounded border border-[#d0d7de] bg-[#f6f8fa] px-2.5 py-1 text-xs text-[#1f2328] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0969da] dark:border-[#30363d] dark:bg-[#0d1117] dark:text-[#e6edf3]"
          >
            {customLabel && (
              <option value="__custom__">Custom: {customLabel}</option>
            )}
            {samples.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={onOpenUpload}
            className="inline-flex items-center gap-1.5 rounded border border-[#d0d7de] bg-white px-2.5 py-1 text-xs font-medium text-[#1f2328] hover:bg-[#f6f8fa] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0969da] dark:border-[#30363d] dark:bg-[#21262d] dark:text-[#e6edf3] dark:hover:bg-[#30363d]"
          >
            <Upload className="h-3.5 w-3.5" strokeWidth={1.75} />
            Upload
          </button>

          <button
            type="button"
            onClick={onDownloadWitness}
            disabled={!canDownload}
            title={canDownload ? "Download validated witness.yml" : "Fix schema errors before downloading"}
            className="inline-flex items-center gap-1.5 rounded bg-[#0969da] px-3 py-1 text-xs font-medium text-white hover:bg-[#0550ae] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0969da] disabled:cursor-not-allowed disabled:opacity-45 dark:bg-[#1f6feb] dark:hover:bg-[#388bfd]"
          >
            <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
            Download witness.yml
          </button>

          <a
            href="https://gitlab.com/sosy-lab/benchmarking/sv-witnesses"
            target="_blank"
            rel="noopener noreferrer"
            className="px-2 py-1 text-xs font-medium text-[#0969da] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0969da] dark:text-[#58a6ff]"
          >
            Witness 2.0 Docs
          </a>

          <button
            type="button"
            onClick={onToggleDarkMode}
            aria-label="Toggle theme"
            className="inline-flex h-7 w-7 items-center justify-center rounded border border-[#d0d7de] bg-white text-[#656d76] hover:bg-[#f6f8fa] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0969da] dark:border-[#30363d] dark:bg-[#21262d] dark:text-[#8b949e] dark:hover:bg-[#30363d]"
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
