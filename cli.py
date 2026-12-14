#!/usr/bin/env python3
"""WitnessLens CLI — Inspect, validate, and repair SV-COMP Witness 2.0 YAML files."""

from __future__ import annotations

import argparse
import asyncio
import json
import sys
from pathlib import Path

# Allow importing backend.app without requiring editable install
REPO_ROOT = Path(__file__).resolve().parent
BACKEND_DIR = REPO_ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.llm_service import repair_or_suggest_invariant  # noqa: E402
from app.witness_parser import lint_witness_yaml  # noqa: E402


def _read_text(path_str: str) -> str:
    path = Path(path_str)
    if not path.exists():
        print(f"Error: file not found: {path}", file=sys.stderr)
        sys.exit(2)
    return path.read_text(encoding="utf-8")


def _print_inspection(c_path: str | None, w_path: str, as_json: bool) -> int:
    witness_yaml = _read_text(w_path)
    c_code = _read_text(c_path) if c_path else ""
    file_name = Path(c_path).name if c_path else Path(w_path).name

    result = lint_witness_yaml(witness_yaml, c_code=c_code, file_name=file_name)

    if as_json:
        print(json.dumps(result.model_dump(), indent=2))
        return 0 if result.valid else 1

    status_label = "VALID" if result.valid else "INVALID"
    print("=" * 72)
    print(f"WitnessLens Inspector  |  Status: {status_label}")
    print(f"Witness : {w_path}")
    if c_path:
        print(f"C Source: {c_path} ({result.c_line_count} lines, {len(result.loops)} loop(s) detected)")
    print(
        f"Lint    : {result.error_count} error(s), {result.warning_count} warning(s), {result.info_count} info(s)"
    )
    print("=" * 72)

    for entry in result.entries:
        prod = entry.metadata.producer
        task = entry.metadata.task
        print(
            f"\nEntry #{entry.entry_index}: {entry.entry_type} "
            f"(format v{entry.metadata.format_version or '?'})"
        )
        print(f"  Producer : {prod.get('name', '?')} {prod.get('version', '')}".rstrip())
        print(f"  Property : {task.get('specification', 'N/A')}")
        print(f"  Items ({len(entry.items)}):")

        for idx, item in enumerate(entry.items, start=1):
            loc_str = f"line {item.location.line}" if item.location.line else "unknown line"
            if item.location.column:
                loc_str += f":{item.location.column}"
            weak_tag = " [WEAK]" if item.is_weak else ""
            print(f"    [{idx}] {item.item_type:<18} @ {loc_str:<12}{weak_tag}")
            if item.value:
                print(f"        expr ({item.format or 'c_expression'}): {item.value}")
            print(f"        note: {item.explanation}")

    if result.issues:
        print("\nDiagnostics:")
        for issue in result.issues:
            loc_hint = f" (yaml:{issue.yaml_line}" if issue.yaml_line else " ("
            if issue.c_line:
                loc_hint += f", c:{issue.c_line}"
            loc_hint += ")"
            print(f"  [{issue.severity.upper():7}] {issue.code}{loc_hint}: {issue.message}")

    return 0 if result.valid else 1


def main() -> int:
    parser = argparse.ArgumentParser(
        prog="cli.py",
        description="WitnessLens CLI for SV-COMP Witness 2.0 inspection, linting, and invariant repair.",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    p_inspect = sub.add_parser("inspect", help="Inspect a C file and SV-COMP Witness 2.0 YAML pair.")
    p_inspect.add_argument("c_file", help="Path to C source file (.c)")
    p_inspect.add_argument("witness_file", help="Path to SV-COMP Witness 2.0 file (.yml)")
    p_inspect.add_argument("--json", action="store_true", help="Output structured JSON")

    p_validate = sub.add_parser("validate", help="Lint an SV-COMP Witness 2.0 YAML file.")
    p_validate.add_argument("witness_file", help="Path to SV-COMP Witness 2.0 file (.yml)")
    p_validate.add_argument("--c-file", default=None, help="Optional C source file for line-bound checks")
    p_validate.add_argument("--json", action="store_true", help="Output structured JSON")

    p_repair = sub.add_parser("repair", help="Suggest or repair a loop invariant at a target C line.")
    p_repair.add_argument("c_file", help="Path to C source file (.c)")
    p_repair.add_argument("witness_file", nargs="?", default="", help="Optional existing witness.yml")
    p_repair.add_argument("--line", type=int, required=True, help="1-based target loop line number")
    p_repair.add_argument("--current", default=None, help="Current weak/failing invariant expression")
    p_repair.add_argument("--json", action="store_true", help="Output structured JSON")

    args = parser.parse_args()

    if args.command == "inspect":
        return _print_inspection(args.c_file, args.witness_file, args.json)
    if args.command == "validate":
        return _print_inspection(args.c_file, args.witness_file, args.json)
    if args.command == "repair":
        c_code = _read_text(args.c_file)
        w_yaml = _read_text(args.witness_file) if args.witness_file else ""
        res = asyncio.run(
            repair_or_suggest_invariant(
                c_code=c_code,
                target_line=args.line,
                witness_yaml=w_yaml,
                current_invariant=args.current,
                file_name=Path(args.c_file).name,
            )
        )
        if args.json:
            print(json.dumps(res.model_dump(), indent=2))
        else:
            print(f"Provider   : {res.provider_used}")
            print(f"Expression : {res.c_expression}")
            print(f"Valid YAML : {res.lint_result.valid}")
            print(f"Explanation: {res.explanation}\n")
            print("YAML Snippet:\n" + res.yaml_snippet)
        return 0

    return 1


if __name__ == "__main__":
    raise SystemExit(main())
