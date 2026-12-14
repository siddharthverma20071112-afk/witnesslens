from pathlib import Path

import pytest

from app.witness_parser import lint_witness_yaml

SAMPLES_DIR = Path(__file__).resolve().parents[2] / "samples"


@pytest.mark.parametrize(
    "c_name,w_name,expected_entry_type",
    [
        ("loop_sum_correct.c", "loop_sum_witness.yml", "invariant_set"),
        ("buffer_overflow_violation.c", "buffer_overflow_witness.yml", "violation_sequence"),
        ("broken_invariant_demo.c", "broken_invariant_witness.yml", "invariant_set"),
    ],
)
def test_builtin_samples_are_schema_valid(c_name: str, w_name: str, expected_entry_type: str):
    c_code = (SAMPLES_DIR / c_name).read_text(encoding="utf-8")
    witness_yaml = (SAMPLES_DIR / w_name).read_text(encoding="utf-8")

    result = lint_witness_yaml(witness_yaml, c_code=c_code, file_name=c_name)
    assert result.valid is True, f"Unexpected errors: {result.issues}"
    assert result.error_count == 0
    assert result.warning_count == 0
    assert len(result.entries) == 1
    assert result.entries[0].entry_type == expected_entry_type
    assert len(result.entries[0].items) > 0


def test_broken_invariant_demo_flags_weak_invariant():
    c_code = (SAMPLES_DIR / "broken_invariant_demo.c").read_text(encoding="utf-8")
    witness_yaml = (SAMPLES_DIR / "broken_invariant_witness.yml").read_text(encoding="utf-8")

    result = lint_witness_yaml(witness_yaml, c_code=c_code, file_name="broken_invariant_demo.c")
    weak_items = [item for item in result.entries[0].items if item.is_weak]
    assert len(weak_items) == 1
    assert weak_items[0].location.line == 22
    assert any(i.code == "WEAK_INVARIANT_HINT" for i in result.issues)


def test_linter_catches_invalid_schema_and_line_bounds():
    c_code = "int main(void) {\n  int x = 0;\n  return x;\n}\n"
    bad_yaml = """
- entry_type: "invariant_set"
  metadata:
    format_version: "1.0"
    producer:
      name: "TestTool"
    task:
      input_files: ["test.c"]
  content:
    - invariant:
        type: "loop_invariant"
        location:
          file_name: "test.c"
          line: 999
        value: "x >= 0"
        format: "python_expression"
"""
    result = lint_witness_yaml(bad_yaml, c_code=c_code, file_name="test.c")
    assert result.valid is False
    codes = {i.code for i in result.issues if i.severity == "error"}
    assert "INVALID_FORMAT_VERSION" in codes
    assert "LINE_OUT_OF_BOUNDS" in codes
    assert "INVALID_FORMAT" in codes


def test_linter_catches_invalid_waypoint_type():
    c_code = "int main(void) {\n  return 0;\n}\n"
    bad_violation = """
- entry_type: "violation_sequence"
  metadata:
    format_version: "2.0"
    producer:
      name: "TestTool"
      version: "1.0"
    task:
      input_files: ["test.c"]
  content:
    - segment:
        - waypoint:
            type: "teleport"
            action: "follow"
            location:
              file_name: "test.c"
              line: 2
"""
    result = lint_witness_yaml(bad_violation, c_code=c_code, file_name="test.c")
    assert result.valid is False
    assert any(i.code == "INVALID_WAYPOINT_TYPE" for i in result.issues)
