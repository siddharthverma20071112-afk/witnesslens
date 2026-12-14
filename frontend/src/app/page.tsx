"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Header } from "@/components/Header";
import { CSourceExplorer } from "@/components/CSourceExplorer";
import { WitnessInspector } from "@/components/WitnessInspector";
import { RepairModal } from "@/components/RepairModal";
import { UploadModal } from "@/components/UploadModal";
import type {
  ParseAndLintResponse,
  RepairInvariantResponse,
  SampleDetail,
  SampleSummary,
  WitnessItem,
} from "@/types/witness";

export default function HomePage() {
  const [darkMode, setDarkMode] = useState(true);
  const [samples, setSamples] = useState<SampleSummary[]>([]);
  const [selectedSampleId, setSelectedSampleId] = useState("loop_sum_correct");
  const [customLabel, setCustomLabel] = useState<string | null>(null);

  const [cCode, setCCode] = useState("");
  const [witnessYaml, setWitnessYaml] = useState("");
  const [fileName, setFileName] = useState("loop_sum_correct.c");
  const [analysis, setAnalysis] = useState<ParseAndLintResponse | null>(null);

  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [highlightedCLine, setHighlightedCLine] = useState<number | null>(null);
  const [highlightedYamlLine, setHighlightedYamlLine] = useState<number | null>(null);

  const [isLoadingSample, setIsLoadingSample] = useState(true);
  const [isValidating, setIsValidating] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [uploadOpen, setUploadOpen] = useState(false);

  const [isRepairingLine, setIsRepairingLine] = useState<number | null>(null);
  const [repairResult, setRepairResult] = useState<RepairInvariantResponse | null>(null);
  const [repairTargetLine, setRepairTargetLine] = useState<number | null>(null);
  const [repairPrevInvariant, setRepairPrevInvariant] = useState<string | null>(null);

  const validateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
  }, [darkMode]);

  const loadSample = useCallback(async (sampleId: string) => {
    setIsLoadingSample(true);
    setErrorBanner(null);
    try {
      const res = await fetch(`/api/samples/${encodeURIComponent(sampleId)}`);
      if (!res.ok) {
        throw new Error(`Failed to load sample (${res.status})`);
      }
      const detail: SampleDetail = await res.json();
      setSelectedSampleId(detail.id);
      setCustomLabel(null);
      setCCode(detail.c_code);
      setWitnessYaml(detail.witness_yaml);
      setFileName(detail.c_filename);
      setAnalysis(detail.analysis);
      setSelectedItemId(detail.analysis.entries[0]?.items[0]?.id ?? null);
      setHighlightedCLine(detail.analysis.entries[0]?.items[0]?.location.line ?? null);
      setHighlightedYamlLine(detail.analysis.entries[0]?.items[0]?.yaml_line ?? null);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : "Could not connect to WitnessLens backend."
      );
    } finally {
      setIsLoadingSample(false);
    }
  }, []);

  useEffect(() => {
    async function init() {
      try {
        const res = await fetch("/api/samples");
        if (res.ok) {
          const list: SampleSummary[] = await res.json();
          setSamples(list);
        }
      } catch {
        // Error handled by loadSample
      }
      await loadSample("loop_sum_correct");
    }
    init();
  }, [loadSample]);

  const runValidation = useCallback(
    async (nextC: string, nextYaml: string, nextFileName: string) => {
      setIsValidating(true);
      try {
        const res = await fetch("/api/validate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            c_code: nextC,
            witness_yaml: nextYaml,
            file_name: nextFileName,
          }),
        });
        if (!res.ok) throw new Error(`Validation failed (${res.status})`);
        const parsed: ParseAndLintResponse = await res.json();
        setAnalysis(parsed);
        setErrorBanner(null);
      } catch (err) {
        setErrorBanner(
          err instanceof Error ? err.message : "Failed to validate Witness YAML."
        );
      } finally {
        setIsValidating(false);
      }
    },
    []
  );

  const handleYamlEdit = (nextYaml: string) => {
    setWitnessYaml(nextYaml);
    if (validateTimerRef.current) clearTimeout(validateTimerRef.current);
    validateTimerRef.current = setTimeout(() => {
      runValidation(cCode, nextYaml, fileName);
    }, 300);
  };

  const handleUploadApply = async (nextC: string, nextYaml: string, nextFile: string) => {
    setCCode(nextC);
    setWitnessYaml(nextYaml);
    setFileName(nextFile);
    setCustomLabel(nextFile);
    setSelectedItemId(null);
    setHighlightedCLine(null);
    setHighlightedYamlLine(null);
    await runValidation(nextC, nextYaml, nextFile);
  };

  const handleSelectItem = (item: WitnessItem) => {
    setSelectedItemId(item.id);
    if (item.location.line != null) {
      setHighlightedCLine(item.location.line);
    }
    if (item.yaml_line != null) {
      setHighlightedYamlLine(item.yaml_line);
    }
  };

  const handleRequestRepair = async (
    line: number,
    currentInvariant: string | null,
    functionName: string | null
  ) => {
    setIsRepairingLine(line);
    setErrorBanner(null);
    try {
      const res = await fetch("/api/repair-invariant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          c_code: cCode,
          target_line: line,
          witness_yaml: witnessYaml,
          current_invariant: currentInvariant,
          file_name: fileName,
          function_name: functionName,
        }),
      });
      if (!res.ok) {
        const msg = await res.text();
        throw new Error(`Repair request failed (${res.status}): ${msg}`);
      }
      const data: RepairInvariantResponse = await res.json();
      setRepairTargetLine(line);
      setRepairPrevInvariant(currentInvariant);
      setRepairResult(data);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "LLM invariant repair failed.");
    } finally {
      setIsRepairingLine(null);
    }
  };

  const handleApplyRepairedYaml = async (updatedYaml: string) => {
    setWitnessYaml(updatedYaml);
    await runValidation(cCode, updatedYaml, fileName);
  };

  const handleDownloadWitness = async () => {
    try {
      const res = await fetch("/api/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          c_code: cCode,
          witness_yaml: witnessYaml,
          file_name: fileName,
        }),
      });
      if (!res.ok) {
        throw new Error("Witness YAML failed schema validation before export.");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "witness.yml";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : "Export failed.");
    }
  };

  const allItems = analysis ? analysis.entries.flatMap((e) => e.items) : [];

  return (
    <div className="flex min-h-screen flex-col">
      <Header
        samples={samples}
        selectedSampleId={selectedSampleId}
        onSelectSample={loadSample}
        onOpenUpload={() => setUploadOpen(true)}
        onDownloadWitness={handleDownloadWitness}
        canDownload={Boolean(analysis?.valid && witnessYaml.trim().length > 0)}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
        customLabel={customLabel}
      />

      {errorBanner && (
        <div className="mx-auto mt-4 w-full max-w-[1800px] px-4 sm:px-6">
          <div className="rounded-md border border-red-500/35 bg-red-500/10 px-4 py-2 text-xs font-medium text-red-800 dark:text-red-200">
            {errorBanner}
          </div>
        </div>
      )}

      <main className="mx-auto flex w-full max-w-[1800px] flex-1 flex-col gap-4 p-4 sm:p-6">
        {isLoadingSample ? (
          <div className="flex flex-1 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white p-12 text-xs font-medium text-[#6B7280] dark:border-[#262930] dark:bg-[#16181D] dark:text-[#9CA3AF]">
            Loading benchmark &amp; witness...
          </div>
        ) : (
          <div className="grid h-[calc(100vh-114px)] min-h-[560px] grid-cols-1 gap-4 lg:grid-cols-2">
            <CSourceExplorer
              cCode={cCode}
              fileName={fileName}
              items={allItems}
              loops={analysis?.loops || []}
              selectedItemId={selectedItemId}
              highlightedLine={highlightedCLine}
              onSelectItem={handleSelectItem}
              onRequestRepair={handleRequestRepair}
              isRepairingLine={isRepairingLine}
            />

            <WitnessInspector
              witnessYaml={witnessYaml}
              onChangeYaml={handleYamlEdit}
              analysis={analysis}
              selectedItemId={selectedItemId}
              highlightedYamlLine={highlightedYamlLine}
              onSelectItem={handleSelectItem}
              onJumpToCLine={(line) => setHighlightedCLine(line)}
              onRequestRepair={handleRequestRepair}
              isRepairingLine={isRepairingLine}
              darkMode={darkMode}
              isValidating={isValidating}
            />
          </div>
        )}
      </main>

      <UploadModal
        key={`${fileName}-${uploadOpen}`}
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        initialC={cCode}
        initialYaml={witnessYaml}
        initialFileName={fileName}
        onApply={handleUploadApply}
      />

      <RepairModal
        result={repairResult}
        targetLine={repairTargetLine}
        previousInvariant={repairPrevInvariant}
        onClose={() => setRepairResult(null)}
        onApplyWitness={handleApplyRepairedYaml}
      />
    </div>
  );
}
