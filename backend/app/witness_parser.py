from __future__ import annotations

import datetime
import hashlib
import re
import uuid
from typing import Any

import yaml

from .models import (
    LintIssue,
    LoopInfo,
    ParseAndLintResponse,
    ParsedEntry,
    WitnessItem,
    WitnessLocation,
    WitnessMetadata,
)

VALID_ENTRY_TYPES = {"invariant_set", "violation_sequence", "ghost_instrumentation"}
VALID_INVARIANT_TYPES = {"loop_invariant", "location_invariant", "loop_transition_invariant"}
VALID_WAYPOINT_TYPES = {
    "branching",
    "assumption",
    "target",
    "function_enter",
    "function_return",
}
VALID_FORMATS = {"c_expression", "acsl_expression"}
VALID_ACTIONS = {"follow", "avoid"}
VALID_DATA_MODELS = {"ILP32", "LP64"}

LOOP_LINE_RE = re.compile(r"^\s*(while\s*\(|for\s*\(|do\s*\{?)")
FUNC_DEF_RE = re.compile(
    r"^\s*(?:[a-zA-Z_][\w\s\*]+?)\s+([a-zA-Z_]\w*)\s*\([^;]*\)\s*\{?\s*$"
)


def detect_loops_in_c(c_code: str) -> list[LoopInfo]:
    """Scan C source code and return detected loop headers with enclosing function names."""
    if not c_code.strip():
        return []

    lines = c_code.splitlines()
    loops: list[LoopInfo] = []
    current_func: str | None = None
    brace_depth = 0

    for idx, raw_line in enumerate(lines, start=1):
        stripped = raw_line.strip()
        if brace_depth == 0 and not stripped.startswith("//") and not stripped.startswith("/*"):
            m_func = FUNC_DEF_RE.match(raw_line)
            if m_func and m_func.group(1) not in {"if", "while", "for", "switch"}:
                current_func = m_func.group(1)

        m_loop = LOOP_LINE_RE.match(raw_line)
        if m_loop:
            token = m_loop.group(1)
            kind = "while" if token.startswith("while") else ("for" if token.startswith("for") else "do")
            loops.append(
                LoopInfo(
                    line=idx,
                    kind=kind,
                    snippet=stripped,
                    function_name=current_func,
                )
            )

        # Approximate brace tracking outside string literals for function scope detection
        brace_depth += raw_line.count("{") - raw_line.count("}")
        if brace_depth <= 0:
            brace_depth = 0
            if "}" in raw_line:
                current_func = None

    return loops


def _extract_yaml_line_map(yaml_text: str) -> dict[tuple[int, ...], int]:
    """Walk PyYAML node AST to map structural tuple paths to 1-based YAML line numbers."""
    line_map: dict[tuple[int, ...], int] = {}
    try:
        root = yaml.compose(yaml_text, Loader=yaml.SafeLoader)
    except yaml.YAMLError:
        return line_map

    if root is None:
        return line_map

    def walk(node: yaml.Node, path: tuple[Any, ...]) -> None:
        line_map[path] = node.start_mark.line + 1
        if isinstance(node, yaml.SequenceNode):
            for i, child in enumerate(node.value):
                walk(child, path + (i,))
        elif isinstance(node, yaml.MappingNode):
            for k_node, v_node in node.value:
                key = k_node.value if isinstance(k_node, yaml.ScalarNode) else str(k_node)
                line_map[path + (str(key),)] = k_node.start_mark.line + 1
                walk(v_node, path + (str(key),))

    walk(root, ())
    return line_map


def _explain_invariant(
    inv_type: str,
    value: str,
    fmt: str,
    line: int | None,
    function_name: str | None,
) -> str:
    loc_desc = f"line {line}" if line is not None else "the target location"
    if function_name:
        loc_desc += f" in `{function_name}()`"

    fmt_label = "ACSL" if fmt == "acsl_expression" else "C"
    if inv_type == "loop_invariant":
        return (
            f"Inductive loop invariant ({fmt_label}) asserted at {loc_desc}: "
            f"`{value}` must hold on loop entry and be preserved by every iteration."
        )
    if inv_type == "loop_transition_invariant":
        return (
            f"Loop transition invariant ({fmt_label}) at {loc_desc} relating pre- and post-iteration "
            f"states via `{value}`."
        )
    return (
        f"Location invariant ({fmt_label}) at {loc_desc}: `{value}` holds whenever control reaches this point."
    )


def _explain_waypoint(
    wp_type: str,
    action: str | None,
    value: str | None,
    line: int | None,
    function_name: str | None,
) -> str:
    loc_desc = f"line {line}" if line is not None else "unknown line"
    if function_name:
        loc_desc += f" in `{function_name}()`"
    verb = "Avoid" if action == "avoid" else "Follow"

    if wp_type == "assumption":
        return f"{verb} assumption at {loc_desc}: constrain symbolic/nondet state with `{value or 'true'}`."
    if wp_type == "branching":
        branch_dir = "true-branch" if str(value).strip() == "true" else (
            "false-branch" if str(value).strip() == "false" else f"branch `{value}`"
        )
        return f"{verb} {branch_dir} at conditional on {loc_desc}."
    if wp_type == "target":
        return f"Error target reached at {loc_desc}: violates the verified safety specification."
    if wp_type == "function_enter":
        return f"{verb} function call entry at {loc_desc}."
    if wp_type == "function_return":
        ret_info = f" with return constraint `{value}`" if value else ""
        return f"{verb} function return at {loc_desc}{ret_info}."
    return f"Waypoint `{wp_type}` ({action or 'follow'}) at {loc_desc}."


def _assess_invariant_weakness(
    inv_type: str,
    value: str,
    line: int | None,
    c_lines: list[str],
) -> tuple[bool, str | None]:
    """Heuristic check flagging obviously trivial or incomplete loop invariants."""
    expr = value.strip()
    if expr in {"1", "true", "0 == 0", "(1)"}:
        return True, "Trivial tautology invariant provides no inductive strength."

    if inv_type == "loop_invariant" and line is not None and 1 <= line <= len(c_lines):
        # Gather loop body + post-loop assert context (~12 lines after loop header)
        window = "\n".join(c_lines[max(0, line - 1) : min(len(c_lines), line + 14)])
        # Check if loop uses bound variables or accumulators not constrained by the invariant
        has_bound_lt = re.search(r"(?:while|for)\s*\([^)]*\b([a-zA-Z_]\w*)\s*<\s*([a-zA-Z_]\w*)", c_lines[line - 1])
        if has_bound_lt:
            idx_var, bound_var = has_bound_lt.group(1), has_bound_lt.group(2)
            if bound_var not in expr and not bound_var.isdigit():
                return (
                    True,
                    f"Loop bound `{bound_var}` is missing from invariant `{expr}`; likely too weak to prove post-loop assertions.",
                )
        # Check for __VERIFIER_assert using variables modified in loop
        m_assert = re.search(r"__VERIFIER_assert\s*\(([^;]+)\)", window)
        if m_assert:
            assert_expr = m_assert.group(1)
            # If assert mentions multiplication / non-linear sum and invariant has no '*' or relation
            if "*" in assert_expr and "*" not in expr and "/" not in expr:
                return (
                    True,
                    "Postcondition involves a multiplicative/closed-form relation not captured by this invariant.",
                )
    return False, None


def lint_witness_yaml(
    witness_yaml: str,
    c_code: str = "",
    file_name: str = "program.c",
) -> ParseAndLintResponse:
    """Parse and lint an SV-COMP Witness 2.0 YAML document against optional C source."""
    issues: list[LintIssue] = []
    entries: list[ParsedEntry] = []

    c_lines = c_code.splitlines() if c_code else []
    c_line_count = len(c_lines)
    loops = detect_loops_in_c(c_code)

    if not witness_yaml or not witness_yaml.strip():
        issues.append(
            LintIssue(
                severity="error",
                code="EMPTY_YAML",
                message="Witness YAML input is empty.",
                path="$",
                yaml_line=1,
            )
        )
        return ParseAndLintResponse(
            valid=False,
            error_count=1,
            warning_count=0,
            info_count=0,
            issues=issues,
            entries=[],
            loops=loops,
            c_line_count=c_line_count,
        )

    try:
        data = yaml.safe_load(witness_yaml)
    except yaml.YAMLError as exc:
        mark = getattr(exc, "problem_mark", None)
        y_line = (mark.line + 1) if mark else 1
        issues.append(
            LintIssue(
                severity="error",
                code="YAML_SYNTAX_ERROR",
                message=f"YAML syntax error: {exc}",
                path="$",
                yaml_line=y_line,
            )
        )
        return ParseAndLintResponse(
            valid=False,
            error_count=1,
            warning_count=0,
            info_count=0,
            issues=issues,
            entries=[],
            loops=loops,
            c_line_count=c_line_count,
        )

    line_map = _extract_yaml_line_map(witness_yaml)

    if not isinstance(data, list) or len(data) == 0:
        issues.append(
            LintIssue(
                severity="error",
                code="INVALID_ROOT",
                message="SV-COMP Witness 2.0 root must be a non-empty YAML sequence (list) of witness entries.",
                path="$",
                yaml_line=1,
            )
        )
        return ParseAndLintResponse(
            valid=False,
            error_count=1,
            warning_count=0,
            info_count=0,
            issues=issues,
            entries=[],
            loops=loops,
            c_line_count=c_line_count,
        )

    loop_lines_with_invariants: set[int] = set()

    for entry_idx, entry in enumerate(data):
        epath = f"$[{entry_idx}]"
        entry_yline = line_map.get((entry_idx,), 1)

        if not isinstance(entry, dict):
            issues.append(
                LintIssue(
                    severity="error",
                    code="INVALID_ENTRY",
                    message="Each witness entry must be a YAML mapping.",
                    path=epath,
                    yaml_line=entry_yline,
                )
            )
            continue

        # 1. entry_type
        entry_type = entry.get("entry_type")
        et_yline = line_map.get((entry_idx, "entry_type"), entry_yline)
        if not entry_type:
            issues.append(
                LintIssue(
                    severity="error",
                    code="MISSING_ENTRY_TYPE",
                    message="Missing required field `entry_type` (expected `invariant_set` or `violation_sequence`).",
                    path=f"{epath}.entry_type",
                    yaml_line=et_yline,
                )
            )
            entry_type = "unknown"
        elif entry_type not in VALID_ENTRY_TYPES:
            issues.append(
                LintIssue(
                    severity="error",
                    code="INVALID_ENTRY_TYPE",
                    message=f"Unsupported `entry_type` `{entry_type}`. Expected one of {sorted(VALID_ENTRY_TYPES)}.",
                    path=f"{epath}.entry_type",
                    yaml_line=et_yline,
                )
            )

        # 2. metadata
        raw_meta = entry.get("metadata")
        meta_yline = line_map.get((entry_idx, "metadata"), entry_yline)
        parsed_meta = WitnessMetadata()

        if not isinstance(raw_meta, dict):
            issues.append(
                LintIssue(
                    severity="error",
                    code="MISSING_METADATA",
                    message="Missing required `metadata` mapping.",
                    path=f"{epath}.metadata",
                    yaml_line=meta_yline,
                )
            )
        else:
            fv = raw_meta.get("format_version")
            fv_yline = line_map.get((entry_idx, "metadata", "format_version"), meta_yline)
            if fv is None:
                issues.append(
                    LintIssue(
                        severity="error",
                        code="MISSING_FORMAT_VERSION",
                        message="Missing required `metadata.format_version` (expected `\"2.0\"`).",
                        path=f"{epath}.metadata.format_version",
                        yaml_line=fv_yline,
                    )
                )
            elif str(fv) != "2.0" or not isinstance(fv, str):
                if fv == 2.0 and not isinstance(fv, str):
                    issues.append(
                        LintIssue(
                            severity="warning",
                            code="FORMAT_VERSION_TYPE",
                            message="`metadata.format_version` should be the string `\"2.0\"`, not a YAML float.",
                            path=f"{epath}.metadata.format_version",
                            yaml_line=fv_yline,
                        )
                    )
                else:
                    issues.append(
                        LintIssue(
                            severity="error",
                            code="INVALID_FORMAT_VERSION",
                            message=f"Unsupported `metadata.format_version` `{fv}`; expected `\"2.0\"`.",
                            path=f"{epath}.metadata.format_version",
                            yaml_line=fv_yline,
                        )
                    )
            parsed_meta.format_version = str(fv) if fv is not None else None
            parsed_meta.uuid = raw_meta.get("uuid")
            parsed_meta.creation_time = raw_meta.get("creation_time")

            if not parsed_meta.uuid:
                issues.append(
                    LintIssue(
                        severity="warning",
                        code="MISSING_UUID",
                        message="Recommended field `metadata.uuid` is missing.",
                        path=f"{epath}.metadata.uuid",
                        yaml_line=meta_yline,
                    )
                )
            if not parsed_meta.creation_time:
                issues.append(
                    LintIssue(
                        severity="warning",
                        code="MISSING_CREATION_TIME",
                        message="Recommended field `metadata.creation_time` (ISO-8601) is missing.",
                        path=f"{epath}.metadata.creation_time",
                        yaml_line=meta_yline,
                    )
                )

            producer = raw_meta.get("producer")
            prod_yline = line_map.get((entry_idx, "metadata", "producer"), meta_yline)
            if not isinstance(producer, dict):
                issues.append(
                    LintIssue(
                        severity="error",
                        code="MISSING_PRODUCER",
                        message="Missing required `metadata.producer` mapping.",
                        path=f"{epath}.metadata.producer",
                        yaml_line=prod_yline,
                    )
                )
            else:
                parsed_meta.producer = producer
                if not producer.get("name"):
                    issues.append(
                        LintIssue(
                            severity="error",
                            code="MISSING_PRODUCER_NAME",
                            message="Missing required `metadata.producer.name`.",
                            path=f"{epath}.metadata.producer.name",
                            yaml_line=prod_yline,
                        )
                    )
                if not producer.get("version"):
                    issues.append(
                        LintIssue(
                            severity="warning",
                            code="MISSING_PRODUCER_VERSION",
                            message="Recommended field `metadata.producer.version` is missing.",
                            path=f"{epath}.metadata.producer.version",
                            yaml_line=prod_yline,
                        )
                    )

            task = raw_meta.get("task")
            task_yline = line_map.get((entry_idx, "metadata", "task"), meta_yline)
            if not isinstance(task, dict):
                issues.append(
                    LintIssue(
                        severity="error",
                        code="MISSING_TASK",
                        message="Missing required `metadata.task` mapping.",
                        path=f"{epath}.metadata.task",
                        yaml_line=task_yline,
                    )
                )
            else:
                parsed_meta.task = task
                if not task.get("input_files"):
                    issues.append(
                        LintIssue(
                            severity="error",
                            code="MISSING_INPUT_FILES",
                            message="Missing required `metadata.task.input_files` list.",
                            path=f"{epath}.metadata.task.input_files",
                            yaml_line=task_yline,
                        )
                    )
                if not task.get("specification"):
                    issues.append(
                        LintIssue(
                            severity="warning",
                            code="MISSING_SPECIFICATION",
                            message="Recommended field `metadata.task.specification` is missing.",
                            path=f"{epath}.metadata.task.specification",
                            yaml_line=task_yline,
                        )
                    )
                dm = task.get("data_model")
                if dm and dm not in VALID_DATA_MODELS:
                    issues.append(
                        LintIssue(
                            severity="error",
                            code="INVALID_DATA_MODEL",
                            message=f"Invalid `metadata.task.data_model` `{dm}`; expected `ILP32` or `LP64`.",
                            path=f"{epath}.metadata.task.data_model",
                            yaml_line=line_map.get((entry_idx, "metadata", "task", "data_model"), task_yline),
                        )
                    )
                elif not dm:
                    issues.append(
                        LintIssue(
                            severity="warning",
                            code="MISSING_DATA_MODEL",
                            message="Recommended field `metadata.task.data_model` (`ILP32` or `LP64`) is missing.",
                            path=f"{epath}.metadata.task.data_model",
                            yaml_line=task_yline,
                        )
                    )
                if not task.get("language"):
                    issues.append(
                        LintIssue(
                            severity="warning",
                            code="MISSING_LANGUAGE",
                            message="Recommended field `metadata.task.language` (e.g., `C`) is missing.",
                            path=f"{epath}.metadata.task.language",
                            yaml_line=task_yline,
                        )
                    )

        # 3. content
        content = entry.get("content")
        content_yline = line_map.get((entry_idx, "content"), entry_yline)
        items: list[WitnessItem] = []

        if content is None:
            issues.append(
                LintIssue(
                    severity="error",
                    code="MISSING_CONTENT",
                    message="Missing required `content` list.",
                    path=f"{epath}.content",
                    yaml_line=content_yline,
                )
            )
        elif not isinstance(content, list):
            issues.append(
                LintIssue(
                    severity="error",
                    code="INVALID_CONTENT_TYPE",
                    message="`content` must be a YAML list.",
                    path=f"{epath}.content",
                    yaml_line=content_yline,
                )
            )
        else:
            for item_idx, item in enumerate(content):
                ipath = f"{epath}.content[{item_idx}]"
                iyline = line_map.get((entry_idx, "content", item_idx), content_yline)
                if not isinstance(item, dict):
                    issues.append(
                        LintIssue(
                            severity="error",
                            code="INVALID_CONTENT_ITEM",
                            message="Each item in `content` must be a YAML mapping.",
                            path=ipath,
                            yaml_line=iyline,
                        )
                    )
                    continue

                if "invariant" in item:
                    inv = item["invariant"]
                    inv_yline = line_map.get((entry_idx, "content", item_idx, "invariant"), iyline)
                    if entry_type == "violation_sequence":
                        issues.append(
                            LintIssue(
                                severity="warning",
                                code="INVARIANT_IN_VIOLATION",
                                message="`invariant` found inside a `violation_sequence` entry.",
                                path=f"{ipath}.invariant",
                                yaml_line=inv_yline,
                            )
                        )
                    if not isinstance(inv, dict):
                        issues.append(
                            LintIssue(
                                severity="error",
                                code="INVALID_INVARIANT_OBJECT",
                                message="`invariant` must be a mapping.",
                                path=f"{ipath}.invariant",
                                yaml_line=inv_yline,
                            )
                        )
                        continue

                    inv_type = inv.get("type")
                    if not inv_type:
                        issues.append(
                            LintIssue(
                                severity="error",
                                code="MISSING_INVARIANT_TYPE",
                                message="Missing required `invariant.type` (e.g. `loop_invariant` or `location_invariant`).",
                                path=f"{ipath}.invariant.type",
                                yaml_line=inv_yline,
                            )
                        )
                        inv_type = "unknown"
                    elif inv_type not in VALID_INVARIANT_TYPES:
                        issues.append(
                            LintIssue(
                                severity="error",
                                code="INVALID_INVARIANT_TYPE",
                                message=f"Invalid `invariant.type` `{inv_type}`. Expected one of {sorted(VALID_INVARIANT_TYPES)}.",
                                path=f"{ipath}.invariant.type",
                                yaml_line=line_map.get((entry_idx, "content", item_idx, "invariant", "type"), inv_yline),
                            )
                        )

                    loc = _parse_and_lint_location(
                        inv.get("location"),
                        f"{ipath}.invariant.location",
                        line_map.get((entry_idx, "content", item_idx, "invariant", "location"), inv_yline),
                        c_line_count,
                        issues,
                    )

                    val = inv.get("value")
                    if val is None or (isinstance(val, str) and not val.strip()):
                        issues.append(
                            LintIssue(
                                severity="error",
                                code="MISSING_INVARIANT_VALUE",
                                message="Missing required non-empty `invariant.value`.",
                                path=f"{ipath}.invariant.value",
                                yaml_line=inv_yline,
                                c_line=loc.line,
                            )
                        )
                        val_str = ""
                    else:
                        val_str = str(val)

                    fmt = inv.get("format")
                    if not fmt:
                        issues.append(
                            LintIssue(
                                severity="error",
                                code="MISSING_FORMAT",
                                message="Missing required `invariant.format` (`c_expression` or `acsl_expression`).",
                                path=f"{ipath}.invariant.format",
                                yaml_line=inv_yline,
                                c_line=loc.line,
                            )
                        )
                        fmt_str = "c_expression"
                    elif fmt not in VALID_FORMATS:
                        issues.append(
                            LintIssue(
                                severity="error",
                                code="INVALID_FORMAT",
                                message=f"Invalid `format` `{fmt}`. Expected `c_expression` or `acsl_expression`.",
                                path=f"{ipath}.invariant.format",
                                yaml_line=line_map.get((entry_idx, "content", item_idx, "invariant", "format"), inv_yline),
                                c_line=loc.line,
                            )
                        )
                        fmt_str = str(fmt)
                    else:
                        fmt_str = str(fmt)

                    is_weak, weakness_reason = _assess_invariant_weakness(
                        inv_type, val_str, loc.line, c_lines
                    )
                    if is_weak and weakness_reason:
                        issues.append(
                            LintIssue(
                                severity="info",
                                code="WEAK_INVARIANT_HINT",
                                message=weakness_reason,
                                path=f"{ipath}.invariant.value",
                                yaml_line=line_map.get((entry_idx, "content", item_idx, "invariant", "value"), inv_yline),
                                c_line=loc.line,
                            )
                        )

                    if loc.line is not None:
                        loop_lines_with_invariants.add(loc.line)

                    items.append(
                        WitnessItem(
                            id=f"e{entry_idx}-i{item_idx}",
                            entry_index=entry_idx,
                            entry_type=entry_type,
                            kind="invariant",
                            item_type=str(inv_type),
                            location=loc,
                            value=val_str,
                            format=fmt_str,
                            explanation=_explain_invariant(
                                str(inv_type), val_str, fmt_str, loc.line, loc.function
                            ),
                            yaml_line=inv_yline,
                            is_weak=is_weak,
                            weakness_reason=weakness_reason,
                        )
                    )

                elif "segment" in item:
                    seg = item["segment"]
                    seg_yline = line_map.get((entry_idx, "content", item_idx, "segment"), iyline)
                    if not isinstance(seg, list):
                        issues.append(
                            LintIssue(
                                severity="error",
                                code="INVALID_SEGMENT",
                                message="`segment` must be a list of waypoint objects.",
                                path=f"{ipath}.segment",
                                yaml_line=seg_yline,
                            )
                        )
                        continue
                    for wp_idx, wp_wrapper in enumerate(seg):
                        wpath = f"{ipath}.segment[{wp_idx}]"
                        wyline = line_map.get((entry_idx, "content", item_idx, "segment", wp_idx), seg_yline)
                        if not isinstance(wp_wrapper, dict) or "waypoint" not in wp_wrapper:
                            issues.append(
                                LintIssue(
                                    severity="error",
                                    code="MISSING_WAYPOINT_KEY",
                                    message="Each segment element must contain a `waypoint` mapping.",
                                    path=wpath,
                                    yaml_line=wyline,
                                )
                            )
                            continue
                        wp_obj = wp_wrapper["waypoint"]
                        wp_yline = line_map.get(
                            (entry_idx, "content", item_idx, "segment", wp_idx, "waypoint"), wyline
                        )
                        parsed_wp = _parse_and_lint_waypoint(
                            wp_obj,
                            f"{wpath}.waypoint",
                            wp_yline,
                            entry_idx,
                            len(items),
                            entry_type,
                            item_idx,
                            c_line_count,
                            issues,
                        )
                        if parsed_wp:
                            items.append(parsed_wp)

                elif "waypoint" in item:
                    wp_yline = line_map.get((entry_idx, "content", item_idx, "waypoint"), iyline)
                    if entry_type == "violation_sequence":
                        issues.append(
                            LintIssue(
                                severity="warning",
                                code="UNWRAPPED_WAYPOINT",
                                message="SV-COMP 2.0 `violation_sequence` waypoints are conventionally wrapped inside `segment: [waypoint: ...]`.",
                                path=f"{ipath}.waypoint",
                                yaml_line=wp_yline,
                            )
                        )
                    parsed_wp = _parse_and_lint_waypoint(
                        item["waypoint"],
                        f"{ipath}.waypoint",
                        wp_yline,
                        entry_idx,
                        len(items),
                        entry_type,
                        None,
                        c_line_count,
                        issues,
                    )
                    if parsed_wp:
                        items.append(parsed_wp)
                else:
                    issues.append(
                        LintIssue(
                            severity="error",
                            code="UNKNOWN_CONTENT_ELEMENT",
                            message="Content element must contain `invariant`, `segment`, or `waypoint`.",
                            path=ipath,
                            yaml_line=iyline,
                        )
                    )

        entries.append(
            ParsedEntry(
                entry_index=entry_idx,
                entry_type=str(entry_type),
                metadata=parsed_meta,
                items=items,
                yaml_line=entry_yline,
            )
        )

    for lp in loops:
        if lp.line in loop_lines_with_invariants:
            lp.has_invariant = True

    error_count = sum(1 for i in issues if i.severity == "error")
    warning_count = sum(1 for i in issues if i.severity == "warning")
    info_count = sum(1 for i in issues if i.severity == "info")

    return ParseAndLintResponse(
        valid=(error_count == 0),
        error_count=error_count,
        warning_count=warning_count,
        info_count=info_count,
        issues=issues,
        entries=entries,
        loops=loops,
        c_line_count=c_line_count,
    )


def _parse_and_lint_location(
    loc: Any,
    path: str,
    yaml_line: int,
    c_line_count: int,
    issues: list[LintIssue],
) -> WitnessLocation:
    if not isinstance(loc, dict):
        issues.append(
            LintIssue(
                severity="error",
                code="MISSING_LOCATION",
                message="Missing required `location` mapping.",
                path=path,
                yaml_line=yaml_line,
            )
        )
        return WitnessLocation()

    fname = str(loc.get("file_name") or "")
    if not fname:
        issues.append(
            LintIssue(
                severity="warning",
                code="MISSING_LOCATION_FILE",
                message="Recommended `location.file_name` is missing.",
                path=f"{path}.file_name",
                yaml_line=yaml_line,
            )
        )

    raw_line = loc.get("line")
    parsed_line: int | None = None
    if raw_line is None or not isinstance(raw_line, int) or isinstance(raw_line, bool):
        issues.append(
            LintIssue(
                severity="error",
                code="INVALID_LINE_NUMBER",
                message="Required `location.line` must be a positive integer.",
                path=f"{path}.line",
                yaml_line=yaml_line,
            )
        )
    elif raw_line < 1:
        issues.append(
            LintIssue(
                severity="error",
                code="LINE_OUT_OF_RANGE",
                message=f"`location.line` ({raw_line}) must be >= 1.",
                path=f"{path}.line",
                yaml_line=yaml_line,
                c_line=raw_line,
            )
        )
        parsed_line = raw_line
    else:
        parsed_line = raw_line
        if c_line_count > 0 and raw_line > c_line_count:
            issues.append(
                LintIssue(
                    severity="error",
                    code="LINE_OUT_OF_BOUNDS",
                    message=f"`location.line` ({raw_line}) exceeds C source line count ({c_line_count}).",
                    path=f"{path}.line",
                    yaml_line=yaml_line,
                    c_line=raw_line,
                )
            )

    raw_col = loc.get("column")
    parsed_col: int | None = None
    if raw_col is not None:
        if not isinstance(raw_col, int) or isinstance(raw_col, bool) or raw_col < 1:
            issues.append(
                LintIssue(
                    severity="error",
                    code="INVALID_COLUMN_NUMBER",
                    message="`location.column` must be an integer >= 1.",
                    path=f"{path}.column",
                    yaml_line=yaml_line,
                    c_line=parsed_line,
                )
            )
        else:
            parsed_col = raw_col

    fn = loc.get("function")
    return WitnessLocation(
        file_name=fname,
        line=parsed_line,
        column=parsed_col,
        function=str(fn) if fn is not None else None,
    )


def _parse_and_lint_waypoint(
    wp: Any,
    path: str,
    yaml_line: int,
    entry_idx: int,
    item_seq: int,
    entry_type: str,
    segment_index: int | None,
    c_line_count: int,
    issues: list[LintIssue],
) -> WitnessItem | None:
    if not isinstance(wp, dict):
        issues.append(
            LintIssue(
                severity="error",
                code="INVALID_WAYPOINT",
                message="`waypoint` must be a YAML mapping.",
                path=path,
                yaml_line=yaml_line,
            )
        )
        return None

    wp_type = wp.get("type")
    if not wp_type:
        issues.append(
            LintIssue(
                severity="error",
                code="MISSING_WAYPOINT_TYPE",
                message="Missing required `waypoint.type`.",
                path=f"{path}.type",
                yaml_line=yaml_line,
            )
        )
        wp_type = "unknown"
    elif wp_type not in VALID_WAYPOINT_TYPES:
        issues.append(
            LintIssue(
                severity="error",
                code="INVALID_WAYPOINT_TYPE",
                message=f"Invalid `waypoint.type` `{wp_type}`. Expected one of {sorted(VALID_WAYPOINT_TYPES)}.",
                path=f"{path}.type",
                yaml_line=yaml_line,
            )
        )

    action = wp.get("action")
    if not action:
        issues.append(
            LintIssue(
                severity="warning",
                code="MISSING_WAYPOINT_ACTION",
                message="Recommended `waypoint.action` (`follow` or `avoid`) is missing.",
                path=f"{path}.action",
                yaml_line=yaml_line,
            )
        )
        action_str = "follow"
    elif action not in VALID_ACTIONS:
        issues.append(
            LintIssue(
                severity="error",
                code="INVALID_WAYPOINT_ACTION",
                message=f"Invalid `waypoint.action` `{action}`; expected `follow` or `avoid`.",
                path=f"{path}.action",
                yaml_line=yaml_line,
            )
        )
        action_str = str(action)
    else:
        action_str = str(action)

    loc = _parse_and_lint_location(
        wp.get("location"),
        f"{path}.location",
        yaml_line,
        c_line_count,
        issues,
    )

    # Extract constraint (standard 2.0) or direct value/format fallback
    val_str: str | None = None
    fmt_str: str | None = None
    constraint = wp.get("constraint")
    if isinstance(constraint, dict):
        if "value" in constraint and constraint["value"] is not None:
            val_str = str(constraint["value"])
        if "format" in constraint and constraint["format"] is not None:
            fmt_str = str(constraint["format"])
            if fmt_str not in VALID_FORMATS:
                issues.append(
                    LintIssue(
                        severity="error",
                        code="INVALID_CONSTRAINT_FORMAT",
                        message=f"Invalid `constraint.format` `{fmt_str}`. Expected `c_expression` or `acsl_expression`.",
                        path=f"{path}.constraint.format",
                        yaml_line=yaml_line,
                        c_line=loc.line,
                    )
                )
    elif "value" in wp:
        val_str = str(wp["value"])
        fmt_str = str(wp.get("format") or "c_expression")
        issues.append(
            LintIssue(
                severity="warning",
                code="FLAT_WAYPOINT_CONSTRAINT",
                message="Waypoint `value`/`format` should be nested under `constraint:` in SV-COMP 2.0.",
                path=path,
                yaml_line=yaml_line,
                c_line=loc.line,
            )
        )

    if wp_type in {"assumption", "branching"} and not val_str:
        issues.append(
            LintIssue(
                severity="warning",
                code="MISSING_WAYPOINT_CONSTRAINT",
                message=f"Waypoint of type `{wp_type}` should specify a `constraint.value`.",
                path=f"{path}.constraint",
                yaml_line=yaml_line,
                c_line=loc.line,
            )
        )

    return WitnessItem(
        id=f"e{entry_idx}-w{item_seq}",
        entry_index=entry_idx,
        entry_type=entry_type,
        kind="waypoint",
        item_type=str(wp_type),
        action=action_str,
        location=loc,
        value=val_str,
        format=fmt_str,
        explanation=_explain_waypoint(str(wp_type), action_str, val_str, loc.line, loc.function),
        yaml_line=yaml_line,
        segment_index=segment_index,
    )


def build_invariant_yaml_snippet(
    c_expression: str,
    file_name: str,
    line: int,
    column: int = 5,
    function_name: str | None = "main",
    fmt: str = "c_expression",
    inv_type: str = "loop_invariant",
) -> str:
    """Build a standalone SV-COMP Witness 2.0 invariant item snippet."""
    loc: dict[str, Any] = {
        "file_name": file_name,
        "line": line,
        "column": column,
    }
    if function_name:
        loc["function"] = function_name

    snippet_obj = [
        {
            "invariant": {
                "type": inv_type,
                "location": loc,
                "value": c_expression,
                "format": fmt,
            }
        }
    ]
    return yaml.safe_dump(snippet_obj, sort_keys=False, default_flow_style=False)


def apply_invariant_to_witness(
    existing_yaml: str,
    c_code: str,
    c_expression: str,
    file_name: str,
    line: int,
    function_name: str | None = "main",
    fmt: str = "c_expression",
) -> str:
    """Update an existing Witness 2.0 YAML document with a repaired/new loop invariant, or create one."""
    c_hash = hashlib.sha256(c_code.encode("utf-8")).hexdigest() if c_code else ("0" * 64)
    now_iso = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    loc_dict: dict[str, Any] = {
        "file_name": file_name,
        "line": line,
        "column": 5,
    }
    if function_name:
        loc_dict["function"] = function_name

    new_inv_item = {
        "invariant": {
            "type": "loop_invariant",
            "location": loc_dict,
            "value": c_expression,
            "format": fmt,
        }
    }

    parsed = None
    if existing_yaml and existing_yaml.strip():
        try:
            parsed = yaml.safe_load(existing_yaml)
        except yaml.YAMLError:
            parsed = None

    if isinstance(parsed, list) and len(parsed) > 0 and isinstance(parsed[0], dict):
        entry = parsed[0]
        if entry.get("entry_type") == "invariant_set" and isinstance(entry.get("content"), list):
            replaced = False
            for idx, item in enumerate(entry["content"]):
                if isinstance(item, dict) and isinstance(item.get("invariant"), dict):
                    inv_loc = item["invariant"].get("location", {})
                    if inv_loc.get("line") == line:
                        # Preserve original column/file_name if available
                        preserved_loc = dict(inv_loc)
                        preserved_loc.setdefault("file_name", file_name)
                        preserved_loc["line"] = line
                        if function_name and "function" not in preserved_loc:
                            preserved_loc["function"] = function_name
                        entry["content"][idx] = {
                            "invariant": {
                                "type": item["invariant"].get("type", "loop_invariant"),
                                "location": preserved_loc,
                                "value": c_expression,
                                "format": fmt,
                            }
                        }
                        replaced = True
                        break
            if not replaced:
                entry["content"].append(new_inv_item)
            return yaml.safe_dump(parsed, sort_keys=False, default_flow_style=False)

    # Create a fresh valid Witness 2.0 invariant_set document
    fresh = [
        {
            "entry_type": "invariant_set",
            "metadata": {
                "format_version": "2.0",
                "uuid": str(uuid.uuid4()),
                "creation_time": now_iso,
                "producer": {
                    "name": "WitnessLens",
                    "version": "1.0.0",
                    "configuration": "llm-invariant-synthesizer",
                },
                "task": {
                    "input_files": [file_name],
                    "input_file_hashes": {file_name: c_hash},
                    "specification": "CHECK( init(main()), LTL(G ! call(reach_error())) )",
                    "data_model": "LP64",
                    "language": "C",
                },
            },
            "content": [new_inv_item],
        }
    ]
    return yaml.safe_dump(fresh, sort_keys=False, default_flow_style=False)
