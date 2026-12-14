from __future__ import annotations

from typing import Any, Literal
from pydantic import BaseModel, Field


class LintIssue(BaseModel):
    severity: Literal["error", "warning", "info"]
    code: str
    message: str
    path: str = ""
    yaml_line: int | None = None
    c_line: int | None = None


class WitnessLocation(BaseModel):
    file_name: str = ""
    line: int | None = None
    column: int | None = None
    function: str | None = None


class WitnessItem(BaseModel):
    id: str
    entry_index: int = 0
    entry_type: str
    kind: Literal["invariant", "waypoint"]
    item_type: str  # e.g. loop_invariant, location_invariant, branching, assumption, target, ...
    action: str | None = None
    location: WitnessLocation
    value: str | None = None
    format: str | None = None
    explanation: str = ""
    yaml_line: int | None = None
    segment_index: int | None = None
    is_weak: bool = False
    weakness_reason: str | None = None


class WitnessMetadata(BaseModel):
    format_version: str | None = None
    uuid: str | None = None
    creation_time: str | None = None
    producer: dict[str, Any] = Field(default_factory=dict)
    task: dict[str, Any] = Field(default_factory=dict)


class ParsedEntry(BaseModel):
    entry_index: int
    entry_type: str
    metadata: WitnessMetadata
    items: list[WitnessItem] = Field(default_factory=list)
    yaml_line: int | None = None


class LoopInfo(BaseModel):
    line: int
    kind: str  # while | for | do
    snippet: str
    function_name: str | None = None
    has_invariant: bool = False


class ParseAndLintResponse(BaseModel):
    valid: bool
    error_count: int
    warning_count: int
    info_count: int
    issues: list[LintIssue] = Field(default_factory=list)
    entries: list[ParsedEntry] = Field(default_factory=list)
    loops: list[LoopInfo] = Field(default_factory=list)
    c_line_count: int = 0


class ValidateRequest(BaseModel):
    c_code: str = ""
    witness_yaml: str
    file_name: str = "program.c"


class RepairInvariantRequest(BaseModel):
    c_code: str
    target_line: int
    witness_yaml: str = ""
    current_invariant: str | None = None
    file_name: str = "program.c"
    function_name: str | None = None


class RepairInvariantResponse(BaseModel):
    c_expression: str
    format: str = "c_expression"
    explanation: str
    yaml_snippet: str
    updated_witness_yaml: str
    lint_result: ParseAndLintResponse
    provider_used: str


class SampleSummary(BaseModel):
    id: str
    title: str
    description: str
    category: Literal["correctness", "violation", "repair_demo"]
    c_filename: str
    witness_filename: str


class SampleDetail(SampleSummary):
    c_code: str
    witness_yaml: str
    analysis: ParseAndLintResponse
