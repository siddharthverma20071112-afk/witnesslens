from __future__ import annotations

import datetime
import hashlib
import re
import uuid
from typing import Any, Literal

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
VALID_WAYPOINT_TYPES = {"branching", "assumption", "target", "function_enter", "function_return"}
VALID_FORMATS = {"c_expression", "acsl_expression"}
VALID_ACTIONS = {"follow", "avoid"}
VALID_DATA_MODELS = {"ILP32", "LP64"}

LOOP_LINE_RE = re.compile(r"^\s*(while\s*\(|for\s*\(|do\s*\{?)")
FUNC_DEF_RE = re.compile(r"^\s*(?:[a-zA-Z_][\w\s\*]+?)\s+([a-zA-Z_]\w*)\s*\([^;]*\)\s*\{?\s*$")


def _add_issue(
    issues: list[LintIssue],
    severity: Literal["error", "warning", "info"],
    code: str,
    message: str,
    path: str = "",
    yaml_line: int | None = None,
    c_line: int | None = None,
) -> None:
    issues.append(
        LintIssue(
            severity=severity,
            code=code,
            message=message,
            path=path,
            yaml_line=yaml_line,
            c_line=c_line,
        )
    )


def detect_loops_in_c(c_code: str) -> list[LoopInfo]:
    if not c_code.strip():
        return []

    loops: list[LoopInfo] = []
    current_func: str | None = None
    brace_depth = 0

    for idx, raw_line in enumerate(c_code.splitlines(), start=1):
        stripped = raw_line.strip()
        if brace_depth == 0 and not stripped.startswith("//") and not stripped.startswith("/*"):
            m_func = FUNC_DEF_RE.match(raw_line)
            if m_func and m_func.group(1) not in {"if", "while", "for", "switch"}:
                current_func = m_func.group(1)

        m_loop = LOOP_LINE_RE.match(raw_line)
        if m_loop:
            token = m_loop.group(1)
            kind = "while" if token.startswith("while") else ("for" if token.startswith("for") else "do")
            loops.append(LoopInfo(line=idx, kind=kind, snippet=stripped, function_name=current_func))

        brace_depth += raw_line.count("{") - raw_line.count("}")
        if brace_depth <= 0:
            brace_depth = 0
            if "}" in raw_line:
                current_func = None

    return loops


def _extract_yaml_line_map(yaml_text: str) -> dict[tuple[Any, ...], int]:
    line_map: dict[tuple[Any, ...], int] = {}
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
                key = str(k_node.value if isinstance(k_node, yaml.ScalarNode) else k_node)
                line_map[path + (key,)] = k_node.start_mark.line + 1
                walk(v_node, path + (key,))

    walk(root, ())
    return line_map


def _explain_invariant(
    inv_type: str, value: str, fmt: str, line: int | None, function_name: str | None
) -> str:
    loc = f"line {line}" if line is not None else "target location"
    if function_name:
        loc += f" in {function_name}()"
    label = "ACSL" if fmt == "acsl_expression" else "C"
    if inv_type == "loop_invariant":
        return f"Loop invariant ({label}) at {loc}: `{value}` holds on entry and after each iteration."
    if inv_type == "loop_transition_invariant":
        return f"Loop transition invariant ({label}) at {loc}: `{value}`."
    return f"Location invariant ({label}) at {loc}: `{value}` holds when control reaches this location."


def _explain_waypoint(
    wp_type: str, action: str | None, value: str | None, line: int | None, function_name: str | None
) -> str:
    loc = f"line {line}" if line is not None else "unknown line"
    if function_name:
        loc += f" in {function_name}()"
    verb = "Avoid" if action == "avoid" else "Follow"
    if wp_type == "assumption":
        return f"{verb} assumption at {loc}: constrain state with `{value or 'true'}`."
    if wp_type == "branching":
        s = str(value).strip()
        branch = "true-branch" if s == "true" else ("false-branch" if s == "false" else f"branch `{value}`")
        return f"{verb} {branch} at {loc}."
    if wp_type == "target":
        return f"Target reached at {loc}: safety specification violated."
    if wp_type == "function_enter":
        return f"{verb} function entry at {loc}."
    if wp_type == "function_return":
        return f"{verb} function return at {loc}" + (f" (`{value}`)." if value else ".")
    return f"Waypoint `{wp_type}` ({action or 'follow'}) at {loc}."


def _assess_invariant_weakness(
    inv_type: str, value: str, line: int | None, c_lines: list[str]
) -> tuple[bool, str | None]:
    expr = value.strip()
    if expr in {"1", "true", "0 == 0", "(1)"}:
        return True, "Trivial tautology provides no inductive strength."

    if inv_type == "loop_invariant" and line is not None and 1 <= line <= len(c_lines):
        window = "\n".join(c_lines[max(0, line - 1) : min(len(c_lines), line + 14)])
        m_bound = re.search(r"(?:while|for)\s*\([^)]*\b([a-zA-Z_]\w*)\s*<\s*([a-zA-Z_]\w*)", c_lines[line - 1])
        if m_bound:
            bound_var = m_bound.group(2)
            if bound_var not in expr and not bound_var.isdigit():
                return (
                    True,
                    f"Loop bound `{bound_var}` is missing from invariant `{expr}`; likely too weak for post-loop assertions.",
                )
        m_assert = re.search(r"__VERIFIER_assert\s*\(([^;]+)\)", window)
        if m_assert and "*" in m_assert.group(1) and "*" not in expr and "/" not in expr:
            return True, "Postcondition involves a multiplicative relation not captured by this invariant."
    return False, None


def _lint_metadata(
    raw_meta: Any,
    epath: str,
    entry_idx: int,
    entry_yline: int,
    line_map: dict[tuple[Any, ...], int],
    issues: list[LintIssue],
) -> WitnessMetadata:
    meta_yline = line_map.get((entry_idx, "metadata"), entry_yline)
    parsed = WitnessMetadata()
    if not isinstance(raw_meta, dict):
        _add_issue(issues, "error", "MISSING_METADATA", "Missing required `metadata` mapping.", f"{epath}.metadata", meta_yline)
        return parsed

    fv = raw_meta.get("format_version")
    fv_yline = line_map.get((entry_idx, "metadata", "format_version"), meta_yline)
    if fv is None:
        _add_issue(issues, "error", "MISSING_FORMAT_VERSION", 'Missing `metadata.format_version` (expected `"2.0"`).', f"{epath}.metadata.format_version", fv_yline)
    elif fv == 2.0 and not isinstance(fv, str):
        _add_issue(issues, "warning", "FORMAT_VERSION_TYPE", '`metadata.format_version` should be string `"2.0"`, not a float.', f"{epath}.metadata.format_version", fv_yline)
    elif str(fv) != "2.0" or not isinstance(fv, str):
        _add_issue(issues, "error", "INVALID_FORMAT_VERSION", f'Unsupported `format_version` `{fv}`; expected `"2.0"`.', f"{epath}.metadata.format_version", fv_yline)

    parsed.format_version = str(fv) if fv is not None else None
    parsed.uuid = raw_meta.get("uuid")
    parsed.creation_time = raw_meta.get("creation_time")
    if not parsed.uuid:
        _add_issue(issues, "warning", "MISSING_UUID", "Recommended `metadata.uuid` is missing.", f"{epath}.metadata.uuid", meta_yline)
    if not parsed.creation_time:
        _add_issue(issues, "warning", "MISSING_CREATION_TIME", "Recommended `metadata.creation_time` is missing.", f"{epath}.metadata.creation_time", meta_yline)

    producer = raw_meta.get("producer")
    prod_yline = line_map.get((entry_idx, "metadata", "producer"), meta_yline)
    if not isinstance(producer, dict):
        _add_issue(issues, "error", "MISSING_PRODUCER", "Missing required `metadata.producer` mapping.", f"{epath}.metadata.producer", prod_yline)
    else:
        parsed.producer = producer
        if not producer.get("name"):
            _add_issue(issues, "error", "MISSING_PRODUCER_NAME", "Missing `metadata.producer.name`.", f"{epath}.metadata.producer.name", prod_yline)
        if not producer.get("version"):
            _add_issue(issues, "warning", "MISSING_PRODUCER_VERSION", "Recommended `metadata.producer.version` is missing.", f"{epath}.metadata.producer.version", prod_yline)

    task = raw_meta.get("task")
    task_yline = line_map.get((entry_idx, "metadata", "task"), meta_yline)
    if not isinstance(task, dict):
        _add_issue(issues, "error", "MISSING_TASK", "Missing required `metadata.task` mapping.", f"{epath}.metadata.task", task_yline)
    else:
        parsed.task = task
        if not task.get("input_files"):
            _add_issue(issues, "error", "MISSING_INPUT_FILES", "Missing `metadata.task.input_files`.", f"{epath}.metadata.task.input_files", task_yline)
        if not task.get("specification"):
            _add_issue(issues, "warning", "MISSING_SPECIFICATION", "Recommended `metadata.task.specification` is missing.", f"{epath}.metadata.task.specification", task_yline)
        dm = task.get("data_model")
        if dm and dm not in VALID_DATA_MODELS:
            _add_issue(issues, "error", "INVALID_DATA_MODEL", f"Invalid `data_model` `{dm}`; expected `ILP32` or `LP64`.", f"{epath}.metadata.task.data_model", line_map.get((entry_idx, "metadata", "task", "data_model"), task_yline))
        elif not dm:
            _add_issue(issues, "warning", "MISSING_DATA_MODEL", "Recommended `metadata.task.data_model` is missing.", f"{epath}.metadata.task.data_model", task_yline)
        if not task.get("language"):
            _add_issue(issues, "warning", "MISSING_LANGUAGE", "Recommended `metadata.task.language` is missing.", f"{epath}.metadata.task.language", task_yline)

    return parsed


def _parse_location(
    loc: Any, path: str, yaml_line: int, c_line_count: int, issues: list[LintIssue]
) -> WitnessLocation:
    if not isinstance(loc, dict):
        _add_issue(issues, "error", "MISSING_LOCATION", "Missing required `location` mapping.", path, yaml_line)
        return WitnessLocation()

    fname = str(loc.get("file_name") or "")
    if not fname:
        _add_issue(issues, "warning", "MISSING_LOCATION_FILE", "Recommended `location.file_name` is missing.", f"{path}.file_name", yaml_line)

    raw_line = loc.get("line")
    parsed_line: int | None = None
    if raw_line is None or not isinstance(raw_line, int) or isinstance(raw_line, bool):
        _add_issue(issues, "error", "INVALID_LINE_NUMBER", "`location.line` must be a positive integer.", f"{path}.line", yaml_line)
    elif raw_line < 1:
        _add_issue(issues, "error", "LINE_OUT_OF_RANGE", f"`location.line` ({raw_line}) must be >= 1.", f"{path}.line", yaml_line, raw_line)
        parsed_line = raw_line
    else:
        parsed_line = raw_line
        if c_line_count > 0 and raw_line > c_line_count:
            _add_issue(issues, "error", "LINE_OUT_OF_BOUNDS", f"`location.line` ({raw_line}) exceeds source line count ({c_line_count}).", f"{path}.line", yaml_line, raw_line)

    raw_col = loc.get("column")
    parsed_col: int | None = None
    if raw_col is not None:
        if not isinstance(raw_col, int) or isinstance(raw_col, bool) or raw_col < 1:
            _add_issue(issues, "error", "INVALID_COLUMN_NUMBER", "`location.column` must be >= 1.", f"{path}.column", yaml_line, parsed_line)
        else:
            parsed_col = raw_col

    fn = loc.get("function")
    return WitnessLocation(file_name=fname, line=parsed_line, column=parsed_col, function=str(fn) if fn is not None else None)


def _parse_invariant(
    inv: Any,
    ipath: str,
    entry_idx: int,
    item_idx: int,
    entry_type: str,
    inv_yline: int,
    c_lines: list[str],
    line_map: dict[tuple[Any, ...], int],
    issues: list[LintIssue],
) -> WitnessItem | None:
    if entry_type == "violation_sequence":
        _add_issue(issues, "warning", "INVARIANT_IN_VIOLATION", "`invariant` inside a `violation_sequence` entry.", f"{ipath}.invariant", inv_yline)
    if not isinstance(inv, dict):
        _add_issue(issues, "error", "INVALID_INVARIANT_OBJECT", "`invariant` must be a mapping.", f"{ipath}.invariant", inv_yline)
        return None

    inv_type = inv.get("type")
    if not inv_type:
        _add_issue(issues, "error", "MISSING_INVARIANT_TYPE", "Missing `invariant.type`.", f"{ipath}.invariant.type", inv_yline)
        inv_type = "unknown"
    elif inv_type not in VALID_INVARIANT_TYPES:
        _add_issue(issues, "error", "INVALID_INVARIANT_TYPE", f"Invalid `invariant.type` `{inv_type}`.", f"{ipath}.invariant.type", line_map.get((entry_idx, "content", item_idx, "invariant", "type"), inv_yline))

    loc = _parse_location(
        inv.get("location"),
        f"{ipath}.invariant.location",
        line_map.get((entry_idx, "content", item_idx, "invariant", "location"), inv_yline),
        len(c_lines),
        issues,
    )

    val = inv.get("value")
    if val is None or (isinstance(val, str) and not val.strip()):
        _add_issue(issues, "error", "MISSING_INVARIANT_VALUE", "Missing non-empty `invariant.value`.", f"{ipath}.invariant.value", inv_yline, loc.line)
        val_str = ""
    else:
        val_str = str(val)

    fmt = inv.get("format")
    if not fmt:
        _add_issue(issues, "error", "MISSING_FORMAT", "Missing `invariant.format`.", f"{ipath}.invariant.format", inv_yline, loc.line)
        fmt_str = "c_expression"
    elif fmt not in VALID_FORMATS:
        _add_issue(issues, "error", "INVALID_FORMAT", f"Invalid `format` `{fmt}`; expected `c_expression` or `acsl_expression`.", f"{ipath}.invariant.format", line_map.get((entry_idx, "content", item_idx, "invariant", "format"), inv_yline), loc.line)
        fmt_str = str(fmt)
    else:
        fmt_str = str(fmt)

    is_weak, weakness_reason = _assess_invariant_weakness(str(inv_type), val_str, loc.line, c_lines)
    if is_weak and weakness_reason:
        _add_issue(issues, "info", "WEAK_INVARIANT_HINT", weakness_reason, f"{ipath}.invariant.value", line_map.get((entry_idx, "content", item_idx, "invariant", "value"), inv_yline), loc.line)

    return WitnessItem(
        id=f"e{entry_idx}-i{item_idx}",
        entry_index=entry_idx,
        entry_type=entry_type,
        kind="invariant",
        item_type=str(inv_type),
        location=loc,
        value=val_str,
        format=fmt_str,
        explanation=_explain_invariant(str(inv_type), val_str, fmt_str, loc.line, loc.function),
        yaml_line=inv_yline,
        is_weak=is_weak,
        weakness_reason=weakness_reason,
    )


def _parse_waypoint(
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
        _add_issue(issues, "error", "INVALID_WAYPOINT", "`waypoint` must be a mapping.", path, yaml_line)
        return None

    wp_type = wp.get("type")
    if not wp_type:
        _add_issue(issues, "error", "MISSING_WAYPOINT_TYPE", "Missing `waypoint.type`.", f"{path}.type", yaml_line)
        wp_type = "unknown"
    elif wp_type not in VALID_WAYPOINT_TYPES:
        _add_issue(issues, "error", "INVALID_WAYPOINT_TYPE", f"Invalid `waypoint.type` `{wp_type}`.", f"{path}.type", yaml_line)

    action = wp.get("action")
    if not action:
        _add_issue(issues, "warning", "MISSING_WAYPOINT_ACTION", "Recommended `waypoint.action` is missing.", f"{path}.action", yaml_line)
        action_str = "follow"
    elif action not in VALID_ACTIONS:
        _add_issue(issues, "error", "INVALID_WAYPOINT_ACTION", f"Invalid `waypoint.action` `{action}`.", f"{path}.action", yaml_line)
        action_str = str(action)
    else:
        action_str = str(action)

    loc = _parse_location(wp.get("location"), f"{path}.location", yaml_line, c_line_count, issues)

    val_str: str | None = None
    fmt_str: str | None = None
    constraint = wp.get("constraint")
    if isinstance(constraint, dict):
        if constraint.get("value") is not None:
            val_str = str(constraint["value"])
        if constraint.get("format") is not None:
            fmt_str = str(constraint["format"])
            if fmt_str not in VALID_FORMATS:
                _add_issue(issues, "error", "INVALID_CONSTRAINT_FORMAT", f"Invalid `constraint.format` `{fmt_str}`.", f"{path}.constraint.format", yaml_line, loc.line)
    elif "value" in wp:
        val_str = str(wp["value"])
        fmt_str = str(wp.get("format") or "c_expression")
        _add_issue(issues, "warning", "FLAT_WAYPOINT_CONSTRAINT", "Waypoint `value`/`format` should be nested under `constraint:`.", path, yaml_line, loc.line)

    if wp_type in {"assumption", "branching"} and not val_str:
        _add_issue(issues, "warning", "MISSING_WAYPOINT_CONSTRAINT", f"Waypoint `{wp_type}` should specify `constraint.value`.", f"{path}.constraint", yaml_line, loc.line)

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


def lint_witness_yaml(witness_yaml: str, c_code: str = "", file_name: str = "program.c") -> ParseAndLintResponse:
    issues: list[LintIssue] = []
    entries: list[ParsedEntry] = []
    c_lines = c_code.splitlines() if c_code else []
    c_line_count = len(c_lines)
    loops = detect_loops_in_c(c_code)

    def build_result() -> ParseAndLintResponse:
        err = sum(1 for i in issues if i.severity == "error")
        warn = sum(1 for i in issues if i.severity == "warning")
        info = sum(1 for i in issues if i.severity == "info")
        return ParseAndLintResponse(
            valid=(err == 0),
            error_count=err,
            warning_count=warn,
            info_count=info,
            issues=issues,
            entries=entries,
            loops=loops,
            c_line_count=c_line_count,
        )

    if not witness_yaml or not witness_yaml.strip():
        _add_issue(issues, "error", "EMPTY_YAML", "Witness YAML input is empty.", "$", 1)
        return build_result()

    try:
        data = yaml.safe_load(witness_yaml)
    except yaml.YAMLError as exc:
        mark = getattr(exc, "problem_mark", None)
        _add_issue(issues, "error", "YAML_SYNTAX_ERROR", f"YAML syntax error: {exc}", "$", (mark.line + 1) if mark else 1)
        return build_result()

    if not isinstance(data, list) or not data:
        _add_issue(issues, "error", "INVALID_ROOT", "SV-COMP Witness 2.0 root must be a non-empty YAML list.", "$", 1)
        return build_result()

    line_map = _extract_yaml_line_map(witness_yaml)
    covered_lines: set[int] = set()

    for entry_idx, entry in enumerate(data):
        epath = f"$[{entry_idx}]"
        entry_yline = line_map.get((entry_idx,), 1)
        if not isinstance(entry, dict):
            _add_issue(issues, "error", "INVALID_ENTRY", "Each witness entry must be a mapping.", epath, entry_yline)
            continue

        entry_type = entry.get("entry_type")
        et_yline = line_map.get((entry_idx, "entry_type"), entry_yline)
        if not entry_type:
            _add_issue(issues, "error", "MISSING_ENTRY_TYPE", "Missing required `entry_type`.", f"{epath}.entry_type", et_yline)
            entry_type = "unknown"
        elif entry_type not in VALID_ENTRY_TYPES:
            _add_issue(issues, "error", "INVALID_ENTRY_TYPE", f"Unsupported `entry_type` `{entry_type}`.", f"{epath}.entry_type", et_yline)

        parsed_meta = _lint_metadata(entry.get("metadata"), epath, entry_idx, entry_yline, line_map, issues)

        content = entry.get("content")
        content_yline = line_map.get((entry_idx, "content"), entry_yline)
        items: list[WitnessItem] = []

        if content is None:
            _add_issue(issues, "error", "MISSING_CONTENT", "Missing required `content` list.", f"{epath}.content", content_yline)
        elif not isinstance(content, list):
            _add_issue(issues, "error", "INVALID_CONTENT_TYPE", "`content` must be a list.", f"{epath}.content", content_yline)
        else:
            for item_idx, item in enumerate(content):
                ipath = f"{epath}.content[{item_idx}]"
                iyline = line_map.get((entry_idx, "content", item_idx), content_yline)
                if not isinstance(item, dict):
                    _add_issue(issues, "error", "INVALID_CONTENT_ITEM", "Content item must be a mapping.", ipath, iyline)
                    continue

                if "invariant" in item:
                    inv_yline = line_map.get((entry_idx, "content", item_idx, "invariant"), iyline)
                    parsed_inv = _parse_invariant(
                        item["invariant"], ipath, entry_idx, item_idx, str(entry_type), inv_yline, c_lines, line_map, issues
                    )
                    if parsed_inv:
                        if parsed_inv.location.line is not None:
                            covered_lines.add(parsed_inv.location.line)
                        items.append(parsed_inv)
                elif "segment" in item:
                    seg = item["segment"]
                    seg_yline = line_map.get((entry_idx, "content", item_idx, "segment"), iyline)
                    if not isinstance(seg, list):
                        _add_issue(issues, "error", "INVALID_SEGMENT", "`segment` must be a list.", f"{ipath}.segment", seg_yline)
                        continue
                    for wp_idx, wp_wrapper in enumerate(seg):
                        wpath = f"{ipath}.segment[{wp_idx}]"
                        wyline = line_map.get((entry_idx, "content", item_idx, "segment", wp_idx), seg_yline)
                        if not isinstance(wp_wrapper, dict) or "waypoint" not in wp_wrapper:
                            _add_issue(issues, "error", "MISSING_WAYPOINT_KEY", "Segment element must contain `waypoint`.", wpath, wyline)
                            continue
                        wp_yline = line_map.get((entry_idx, "content", item_idx, "segment", wp_idx, "waypoint"), wyline)
                        parsed_wp = _parse_waypoint(
                            wp_wrapper["waypoint"], f"{wpath}.waypoint", wp_yline, entry_idx, len(items), str(entry_type), item_idx, c_line_count, issues
                        )
                        if parsed_wp:
                            items.append(parsed_wp)
                elif "waypoint" in item:
                    wp_yline = line_map.get((entry_idx, "content", item_idx, "waypoint"), iyline)
                    if entry_type == "violation_sequence":
                        _add_issue(issues, "warning", "UNWRAPPED_WAYPOINT", "Waypoints in `violation_sequence` should be wrapped in `segment:`.", f"{ipath}.waypoint", wp_yline)
                    parsed_wp = _parse_waypoint(
                        item["waypoint"], f"{ipath}.waypoint", wp_yline, entry_idx, len(items), str(entry_type), None, c_line_count, issues
                    )
                    if parsed_wp:
                        items.append(parsed_wp)
                else:
                    _add_issue(issues, "error", "UNKNOWN_CONTENT_ELEMENT", "Element must contain `invariant`, `segment`, or `waypoint`.", ipath, iyline)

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
        if lp.line in covered_lines:
            lp.has_invariant = True

    return build_result()


def build_invariant_yaml_snippet(
    c_expression: str,
    file_name: str,
    line: int,
    column: int = 5,
    function_name: str | None = "main",
    fmt: str = "c_expression",
    inv_type: str = "loop_invariant",
) -> str:
    loc: dict[str, Any] = {"file_name": file_name, "line": line, "column": column}
    if function_name:
        loc["function"] = function_name
    obj = [{"invariant": {"type": inv_type, "location": loc, "value": c_expression, "format": fmt}}]
    return yaml.safe_dump(obj, sort_keys=False, default_flow_style=False)


def apply_invariant_to_witness(
    existing_yaml: str,
    c_code: str,
    c_expression: str,
    file_name: str,
    line: int,
    function_name: str | None = "main",
    fmt: str = "c_expression",
) -> str:
    c_hash = hashlib.sha256(c_code.encode("utf-8")).hexdigest() if c_code else ("0" * 64)
    now_iso = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

    loc_dict: dict[str, Any] = {"file_name": file_name, "line": line, "column": 5}
    if function_name:
        loc_dict["function"] = function_name

    new_item = {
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

    if isinstance(parsed, list) and parsed and isinstance(parsed[0], dict):
        entry = parsed[0]
        if entry.get("entry_type") == "invariant_set" and isinstance(entry.get("content"), list):
            replaced = False
            for idx, item in enumerate(entry["content"]):
                if isinstance(item, dict) and isinstance(item.get("invariant"), dict):
                    inv_loc = item["invariant"].get("location", {})
                    if inv_loc.get("line") == line:
                        preserved = dict(inv_loc)
                        preserved.setdefault("file_name", file_name)
                        preserved["line"] = line
                        if function_name and "function" not in preserved:
                            preserved["function"] = function_name
                        entry["content"][idx] = {
                            "invariant": {
                                "type": item["invariant"].get("type", "loop_invariant"),
                                "location": preserved,
                                "value": c_expression,
                                "format": fmt,
                            }
                        }
                        replaced = True
                        break
            if not replaced:
                entry["content"].append(new_item)
            return yaml.safe_dump(parsed, sort_keys=False, default_flow_style=False)

    fresh = [
        {
            "entry_type": "invariant_set",
            "metadata": {
                "format_version": "2.0",
                "uuid": str(uuid.uuid4()),
                "creation_time": now_iso,
                "producer": {"name": "WitnessLens", "version": "1.0.0"},
                "task": {
                    "input_files": [file_name],
                    "input_file_hashes": {file_name: c_hash},
                    "specification": "CHECK( init(main()), LTL(G ! call(reach_error())) )",
                    "data_model": "LP64",
                    "language": "C",
                },
            },
            "content": [new_item],
        }
    ]
    return yaml.safe_dump(fresh, sort_keys=False, default_flow_style=False)
