"use client";

import React, { useEffect, useMemo, useRef } from "react";
import Prism from "prismjs";
import "prismjs/components/prism-c";
import { AlertTriangle, CheckCircle2, FileCode, Target, Wrench } from "lucide-react";
import type { LoopInfo, WitnessItem } from "@/types/witness";

interface CSourceExplorerProps {
  cCode: string;
  fileName: string;
  items: WitnessItem[];
  loops: LoopInfo[];
  selectedItemId: string | null;
  highlightedLine: number | null;
  onSelectItem: (item: WitnessItem) => void;
  onRequestRepair: (line: number, currentInvariant: string | null, functionName: string | null) => void;
  isRepairingLine: number | null;
}

const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-1 dark:focus-visible:ring-offset-[#16181D]";

export function CSourceExplorer({
  cCode,
  fileName,
  items,
  loops,
  selectedItemId,
  highlightedLine,
  onSelectItem,
  onRequestRepair,
  isRepairingLine,
}: CSourceExplorerProps) {
  const lineRefs = useRef<Record<number, HTMLDivElement | null>>({});

  const lines = useMemo(() => cCode.split(/\r?\n/), [cCode]);

  const itemsByLine = useMemo(() => {
    const map = new Map<number, WitnessItem[]>();
    for (const item of items) {
      const ln = item.location.line;
      if (ln != null) {
        const list = map.get(ln) || [];
        list.push(item);
        map.set(ln, list);
      }
    }
    return map;
  }, [items]);

  const loopByLine = useMemo(() => {
    const map = new Map<number, LoopInfo>();
    for (const lp of loops) {
      map.set(lp.line, lp);
    }
    return map;
  }, [loops]);

  useEffect(() => {
    if (highlightedLine != null && lineRefs.current[highlightedLine]) {
      lineRefs.current[highlightedLine]?.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }
  }, [highlightedLine]);

  return (
    <section className="flex h-full flex-col overflow-hidden rounded-lg border border-[#E5E7EB] bg-white dark:border-[#262930] dark:bg-[#16181D]">
      {/* Pane Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] bg-[#F4F4F5] px-4 py-2.5 dark:border-[#262930] dark:bg-[#111318]">
        <div className="flex items-center gap-2">
          <FileCode className="h-4 w-4 text-[#6B7280] dark:text-[#9CA3AF]" strokeWidth={1.75} />
          <span className="font-mono text-xs font-semibold text-[#111827] dark:text-[#F3F4F6]">
            {fileName}
          </span>
          <span className="rounded-md border border-[#E5E7EB] bg-white px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-[#6B7280] dark:border-[#262930] dark:bg-[#16181D] dark:text-[#9CA3AF]">
            {lines.length} lines
          </span>
        </div>

        <div className="flex items-center gap-4 text-[11px] font-medium text-[#6B7280] dark:text-[#9CA3AF]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-emerald-600 dark:bg-emerald-400" />
            Invariant
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-amber-500 dark:bg-amber-400" />
            Waypoint / Weak
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-red-600 dark:bg-red-400" />
            Target
          </span>
        </div>
      </div>

      {/* Scrollable Code View */}
      <div className="prism-light dark:prism-dark flex-1 overflow-auto py-2 font-mono text-[13px] leading-6">
        {lines.map((rawLine, idx) => {
          const lineNum = idx + 1;
          const lineItems = itemsByLine.get(lineNum) || [];
          const loopInfo = loopByLine.get(lineNum);
          const hasSelected = lineItems.some((it) => it.id === selectedItemId);
          const isHighlighted = highlightedLine === lineNum || hasSelected;

          const hasTarget = lineItems.some((it) => it.item_type === "target");
          const hasWeak = lineItems.some((it) => it.is_weak);
          const hasInvariant = lineItems.some((it) => it.kind === "invariant");
          const hasWaypoint = lineItems.some((it) => it.kind === "waypoint");

          let rowStyle = "border-l-2 border-l-transparent hover:bg-[#F4F4F5]/70 dark:hover:bg-[#1C1F26]";
          if (isHighlighted) {
            rowStyle =
              "border-l-2 border-l-blue-600 bg-blue-600/10 dark:border-l-blue-500 dark:bg-blue-500/10";
          } else if (hasTarget) {
            rowStyle =
              "border-l-2 border-l-red-600 bg-red-600/8 hover:bg-red-600/12 dark:border-l-red-500 dark:bg-red-500/10";
          } else if (hasWeak) {
            rowStyle =
              "border-l-2 border-l-amber-500 bg-amber-500/8 hover:bg-amber-500/12 dark:border-l-amber-400 dark:bg-amber-500/10";
          } else if (hasInvariant) {
            rowStyle =
              "border-l-2 border-l-emerald-600 bg-emerald-600/8 hover:bg-emerald-600/12 dark:border-l-emerald-500 dark:bg-emerald-500/10";
          } else if (hasWaypoint) {
            rowStyle =
              "border-l-2 border-l-amber-500 bg-amber-500/8 hover:bg-amber-500/12 dark:border-l-amber-400 dark:bg-amber-500/10";
          }

          const highlightedHtml = Prism.highlight(
            rawLine || " ",
            Prism.languages.c,
            "c"
          );

          const firstInvariant = lineItems.find((it) => it.kind === "invariant");
          const showRepairBtn = Boolean(loopInfo || firstInvariant?.is_weak);

          return (
            <div
              key={lineNum}
              ref={(el) => {
                lineRefs.current[lineNum] = el;
              }}
              onClick={() => {
                if (lineItems.length > 0) {
                  onSelectItem(lineItems[0]);
                }
              }}
              className={`group flex min-w-max items-center justify-between gap-4 px-3 transition-colors ${
                lineItems.length > 0 ? "cursor-pointer" : ""
              } ${rowStyle}`}
            >
              <div className="flex items-center">
                <span
                  className={`mr-4 inline-block w-8 select-none text-right text-xs tabular-nums ${
                    lineItems.length > 0
                      ? "font-semibold text-[#111827] dark:text-[#F3F4F6]"
                      : "text-[#9CA3AF] dark:text-[#4B5563]"
                  }`}
                >
                  {lineNum}
                </span>
                <pre
                  className="m-0 whitespace-pre font-mono text-[13px]"
                  dangerouslySetInnerHTML={{ __html: highlightedHtml }}
                />
              </div>

              {/* Witness Annotations & Invariant Action */}
              <div className="flex shrink-0 items-center gap-1.5 pr-1">
                {lineItems.map((it) => {
                  const isSel = it.id === selectedItemId;
                  if (it.kind === "invariant") {
                    return (
                      <button
                        key={it.id}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectItem(it);
                        }}
                        title={it.value || it.item_type}
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-sans text-[11px] font-medium transition-colors ${focusRing} ${
                          it.is_weak
                            ? "border-amber-500/35 bg-amber-500/10 text-amber-800 hover:border-amber-500/60 dark:text-amber-300"
                            : "border-emerald-600/30 bg-emerald-600/10 text-emerald-800 hover:border-emerald-600/60 dark:text-emerald-300"
                        } ${isSel ? "ring-1 ring-blue-600 dark:ring-blue-500" : ""}`}
                      >
                        {it.is_weak ? (
                          <AlertTriangle className="h-3 w-3" strokeWidth={1.75} />
                        ) : (
                          <CheckCircle2 className="h-3 w-3" strokeWidth={1.75} />
                        )}
                        <span>{it.item_type === "loop_invariant" ? "loop inv" : "loc inv"}</span>
                      </button>
                    );
                  }

                  const isTarget = it.item_type === "target";
                  return (
                    <button
                      key={it.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectItem(it);
                      }}
                      title={it.explanation}
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-sans text-[11px] font-medium transition-colors ${focusRing} ${
                        isTarget
                          ? "border-red-600/35 bg-red-600/10 text-red-800 hover:border-red-600/60 dark:text-red-300"
                          : "border-amber-500/35 bg-amber-500/10 text-amber-800 hover:border-amber-500/60 dark:text-amber-300"
                      } ${isSel ? "ring-1 ring-blue-600 dark:ring-blue-500" : ""}`}
                    >
                      {isTarget && <Target className="h-3 w-3" strokeWidth={1.75} />}
                      <span>{it.item_type}</span>
                      {it.value && (
                        <code className="max-w-[96px] truncate rounded bg-black/5 px-1 text-[10px] dark:bg-white/10">
                          {it.value}
                        </code>
                      )}
                    </button>
                  );
                })}

                {showRepairBtn && (
                  <button
                    type="button"
                    disabled={isRepairingLine === lineNum}
                    onClick={(e) => {
                      e.stopPropagation();
                      onRequestRepair(
                        lineNum,
                        firstInvariant?.value || null,
                        loopInfo?.function_name || firstInvariant?.location.function || "main"
                      );
                    }}
                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-sans text-[11px] font-medium transition-colors ${focusRing} ${
                      firstInvariant?.is_weak
                        ? "border-blue-600 bg-blue-600 text-white hover:bg-blue-700 dark:hover:bg-blue-500"
                        : "border-[#E5E7EB] bg-white text-[#374151] opacity-85 hover:border-[#D1D5DB] hover:bg-[#F9FAFB] group-hover:opacity-100 dark:border-[#262930] dark:bg-[#16181D] dark:text-[#D1D5DB] dark:hover:border-[#363B45] dark:hover:bg-[#1E2128]"
                    } disabled:opacity-50`}
                  >
                    <Wrench className="h-3 w-3" strokeWidth={1.75} />
                    <span>
                      {isRepairingLine === lineNum
                        ? "Synthesizing"
                        : firstInvariant
                          ? "Repair Invariant"
                          : "Suggest Invariant"}
                    </span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
