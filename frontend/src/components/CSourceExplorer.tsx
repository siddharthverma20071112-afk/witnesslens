"use client";

import React, { useEffect, useMemo, useRef } from "react";
import Prism from "prismjs";
import "prismjs/components/prism-c";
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
    <section className="flex h-full flex-col overflow-hidden rounded border border-[#d0d7de] bg-white dark:border-[#30363d] dark:bg-[#0d1117]">
      <div className="flex items-center justify-between border-b border-[#d0d7de] bg-[#f6f8fa] px-3 py-2 dark:border-[#30363d] dark:bg-[#161b22]">
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs font-semibold text-[#1f2328] dark:text-[#e6edf3]">
            {fileName}
          </span>
          <span className="text-xs tabular-nums text-[#656d76] dark:text-[#8b949e]">
            ({lines.length} lines)
          </span>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-[#656d76] dark:text-[#8b949e]">
          <span>Green: Invariant</span>
          <span>Amber: Waypoint / Weak</span>
          <span>Red: Target</span>
        </div>
      </div>

      <div className="prism-light dark:prism-dark flex-1 overflow-auto py-1.5 font-mono text-[13px] leading-6">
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

          let rowStyle = "border-l-2 border-l-transparent hover:bg-[#f6f8fa] dark:hover:bg-[#161b22]";
          if (isHighlighted) {
            rowStyle = "border-l-2 border-l-[#0969da] bg-[#ddf4ff]/70 dark:border-l-[#58a6ff] dark:bg-[#388bfd]/15";
          } else if (hasTarget) {
            rowStyle = "border-l-2 border-l-[#cf222e] bg-[#ffebe9]/60 dark:border-l-[#f85149] dark:bg-[#f85149]/15";
          } else if (hasWeak || hasWaypoint) {
            rowStyle = "border-l-2 border-l-[#9a6700] bg-[#fff8c5]/70 dark:border-l-[#d29922] dark:bg-[#d29922]/15";
          } else if (hasInvariant) {
            rowStyle = "border-l-2 border-l-[#1a7f37] bg-[#dafbe1]/60 dark:border-l-[#3fb950] dark:bg-[#2ea043]/15";
          }

          const highlightedHtml = Prism.highlight(rawLine || " ", Prism.languages.c, "c");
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
              className={`group flex min-w-max items-center justify-between gap-4 px-3 ${
                lineItems.length > 0 ? "cursor-pointer" : ""
              } ${rowStyle}`}
            >
              <div className="flex items-center">
                <span className="mr-4 inline-block w-7 select-none text-right text-xs tabular-nums text-[#6e7781] dark:text-[#6e7681]">
                  {lineNum}
                </span>
                <pre
                  className="m-0 whitespace-pre font-mono text-[13px]"
                  dangerouslySetInnerHTML={{ __html: highlightedHtml }}
                />
              </div>

              <div className="flex shrink-0 items-center gap-1.5 pr-1">
                {lineItems.map((it) => {
                  const isSel = it.id === selectedItemId;
                  const isInv = it.kind === "invariant";
                  const isTarget = it.item_type === "target";

                  let tagColor = "border-[#9a6700]/40 bg-[#fff8c5] text-[#7d4e00] dark:border-[#d29922]/40 dark:bg-[#d29922]/20 dark:text-[#e3b341]";
                  if (isInv && !it.is_weak) {
                    tagColor = "border-[#1a7f37]/35 bg-[#dafbe1] text-[#116329] dark:border-[#3fb950]/40 dark:bg-[#2ea043]/20 dark:text-[#56d364]";
                  } else if (isTarget) {
                    tagColor = "border-[#cf222e]/40 bg-[#ffebe9] text-[#a40e26] dark:border-[#f85149]/40 dark:bg-[#f85149]/20 dark:text-[#ff7b72]";
                  }

                  return (
                    <button
                      key={it.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectItem(it);
                      }}
                      title={it.value || it.explanation}
                      className={`rounded border px-1.5 py-0.5 font-sans text-[11px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0969da] ${tagColor} ${
                        isSel ? "underline" : ""
                      }`}
                    >
                      {it.item_type}
                      {it.is_weak ? " (weak)" : ""}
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
                    className={`rounded border px-2 py-0.5 font-sans text-[11px] font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0969da] disabled:opacity-50 ${
                      firstInvariant?.is_weak
                        ? "border-[#0969da] bg-[#0969da] text-white hover:bg-[#0550ae]"
                        : "border-[#d0d7de] bg-white text-[#1f2328] hover:bg-[#f6f8fa] dark:border-[#30363d] dark:bg-[#21262d] dark:text-[#e6edf3] dark:hover:bg-[#30363d]"
                    }`}
                  >
                    {isRepairingLine === lineNum
                      ? "Synthesizing..."
                      : firstInvariant
                        ? "Repair Invariant"
                        : "Suggest Invariant"}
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
