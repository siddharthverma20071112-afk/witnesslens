from __future__ import annotations

import json
import os
import re
from typing import Any

import httpx

from .models import RepairInvariantResponse
from .witness_parser import (
    apply_invariant_to_witness,
    build_invariant_yaml_snippet,
    lint_witness_yaml,
)


def _detect_provider() -> tuple[str, str | None, str | None, str]:
    explicit = os.getenv("LLM_PROVIDER", "").strip().lower()
    api_key = (
        os.getenv("LLM_API_KEY")
        or os.getenv("OPENAI_API_KEY")
        or os.getenv("ANTHROPIC_API_KEY")
        or ""
    ).strip() or None
    base_url = os.getenv("LLM_BASE_URL", "").strip() or None
    ollama_url = os.getenv("OLLAMA_BASE_URL", "").strip() or None

    if explicit in {"mock", "fallback"}:
        return "mock", None, None, "heuristic"
    if explicit == "anthropic" or (not explicit and os.getenv("ANTHROPIC_API_KEY")):
        return "anthropic", os.getenv("ANTHROPIC_API_KEY") or api_key, base_url, os.getenv("LLM_MODEL", "claude-3-5-sonnet-latest")
    if explicit == "ollama" or (not explicit and ollama_url):
        resolved = base_url or (ollama_url.rstrip("/") + "/v1" if ollama_url else "http://localhost:11434/v1")
        return "ollama", api_key or "ollama", resolved, os.getenv("LLM_MODEL", "llama3.1")
    if explicit == "openai" or api_key:
        return "openai", api_key, base_url, os.getenv("LLM_MODEL", "gpt-4o-mini")
    return "mock", None, None, "heuristic"


def _numbered_context(c_code: str, target_line: int, radius: int = 25) -> str:
    lines = c_code.splitlines()
    start = max(1, target_line - radius)
    end = min(len(lines), target_line + radius)
    return "\n".join(
        f"{'>>' if ln == target_line else '  '} {ln:3d}: {lines[ln - 1]}"
        for ln in range(start, end + 1)
    )


def _build_prompt(
    c_code: str, target_line: int, current_invariant: str | None, witness_yaml: str
) -> str:
    parts = [
        f"Synthesize a sound inductive C loop invariant at line {target_line} for SV-COMP Witness 2.0.",
        'Return JSON with keys: "c_expression", "format" ("c_expression" or "acsl_expression"), and "explanation".',
        "",
        "```c",
        _numbered_context(c_code, target_line),
        "```",
    ]
    if current_invariant:
        parts.append(f"\nCurrent invariant at line {target_line}: `{current_invariant}`")
    if witness_yaml.strip():
        parts.append("\nWitness excerpt:\n```yaml\n" + witness_yaml[:1500] + "\n```")
    return "\n".join(parts)


async def _call_openai_compatible(
    prompt: str, api_key: str | None, base_url: str | None, model: str
) -> dict[str, Any]:
    from openai import AsyncOpenAI

    client = AsyncOpenAI(api_key=api_key or "ollama", base_url=base_url)
    resp = await client.chat.completions.create(
        model=model,
        temperature=0.1,
        response_format={"type": "json_object"},
        messages=[
            {"role": "system", "content": "Return valid JSON with c_expression, format, and explanation."},
            {"role": "user", "content": prompt},
        ],
        timeout=30.0,
    )
    return json.loads(resp.choices[0].message.content or "{}")


async def _call_anthropic(
    prompt: str, api_key: str, base_url: str | None, model: str
) -> dict[str, Any]:
    url = (base_url or "https://api.anthropic.com").rstrip("/") + "/v1/messages"
    async with httpx.AsyncClient(timeout=30.0) as client:
        resp = await client.post(
            url,
            headers={
                "x-api-key": api_key,
                "anthropic-version": "2023-06-01",
                "content-type": "application/json",
            },
            json={
                "model": model,
                "max_tokens": 700,
                "temperature": 0.1,
                "messages": [{"role": "user", "content": prompt}],
            },
        )
        resp.raise_for_status()
        blocks = resp.json().get("content", [])
        text = "".join(b.get("text", "") for b in blocks if b.get("type") == "text")
        m = re.search(r"\{.*\}", text, re.DOTALL)
        return json.loads(m.group(0) if m else text)


def _mock_synthesize_invariant(
    c_code: str, target_line: int, current_invariant: str | None
) -> tuple[str, str]:
    lines = c_code.splitlines()
    idx0 = max(0, target_line - 1)
    header = lines[idx0] if idx0 < len(lines) else ""
    before = "\n".join(lines[max(0, idx0 - 12) : idx0])
    after = "\n".join(lines[idx0 : min(len(lines), idx0 + 18)])

    if "max_seen" in after and re.search(r"sum\s*=\s*sum\s*\+\s*i", after):
        expr = "0 <= i && i <= n && 2 * sum == i * (i - 1) && (i == 0 ? max_seen == 0 : max_seen == i - 1)"
        explanation = (
            "Base case (i = 0): sum = 0 satisfies 2*0 == 0*(-1) and max_seen == 0. "
            "Step: if 2*sum == i*(i-1) with i < n, then 2*(sum + i) == (i+1)*i and max_seen updates to i. "
            "Exit (i == n > 0) implies sum == n*(n-1)/2 and max_seen == n - 1."
        )
        return expr, explanation

    if re.search(r"i\s*=\s*i\s*\+\s*1\s*;\s*\n\s*sum\s*=\s*sum\s*\+\s*i", after):
        expr = "0 <= i && i <= n && 2 * sum == (long long)i * (i + 1)"
        explanation = (
            "Base case (i = 0, sum = 0): 0 <= 0 <= n and 2*0 == 0*1. "
            "Step: i' = i + 1 and sum' = sum + i' preserve 2*sum' == i'*(i'+1). "
            "Exit (i == n) implies 2*sum == n*(n+1)."
        )
        return expr, explanation

    m_cmp = re.search(r"\b([a-zA-Z_]\w*)\s*(<=|<)\s*([a-zA-Z_]\w*)", header)
    if m_cmp:
        var, op, bound = m_cmp.group(1), m_cmp.group(2), m_cmp.group(3)
        clauses = [f"0 <= {var}"]
        if not bound.isdigit():
            clauses.append(f"{bound} >= 0")
            clauses.append(f"{var} <= {bound}" if op == "<" else f"{var} <= {bound} + 1")
        else:
            clauses.append(f"{var} <= {bound}")

        m_acc = re.search(r"\b([a-zA-Z_]\w*)\s*(?:\+=|=\s*\1\s*\+)\s*(\d+|[a-zA-Z_]\w*)", after)
        if m_acc and m_acc.group(1) != var:
            acc, step_val = m_acc.group(1), m_acc.group(2)
            if step_val == var:
                clauses.append(f"2 * {acc} == {var} * ({var} - 1)")
            elif step_val.isdigit():
                clauses.append(f"{acc} == {var} * {step_val}")
            else:
                clauses.append(f"{acc} >= 0")

        expr = " && ".join(clauses)
        if current_invariant and current_invariant.strip() == expr:
            expr = f"{expr} && ({var} == {bound} || {var} < {bound})"
        explanation = f"Bounded invariant `{expr}` holds on entry ({var} = 0) and bounds `{var}` against `{bound}` at exit."
        return expr, explanation

    m_vars = re.findall(r"\b(?:int|long|unsigned|size_t)\s+([a-zA-Z_]\w*)\s*=", before)
    expr = " && ".join([f"{v} >= 0" for v in dict.fromkeys(m_vars)][:3]) if m_vars else "1"
    explanation = f"Offline fallback candidate `{expr}` derived from variables in scope before line {target_line}."
    return expr, explanation


async def repair_or_suggest_invariant(
    c_code: str,
    target_line: int,
    witness_yaml: str = "",
    current_invariant: str | None = None,
    file_name: str = "program.c",
    function_name: str | None = None,
) -> RepairInvariantResponse:
    provider, api_key, base_url, model = _detect_provider()
    c_expr: str | None = None
    explanation: str | None = None
    fmt = "c_expression"
    used_provider = f"{provider}:{model}"

    if provider in {"openai", "ollama"}:
        try:
            result = await _call_openai_compatible(
                _build_prompt(c_code, target_line, current_invariant, witness_yaml),
                api_key,
                base_url,
                model,
            )
            c_expr = str(result.get("c_expression") or "").strip()
            explanation = str(result.get("explanation") or "").strip()
            if result.get("format") in {"c_expression", "acsl_expression"}:
                fmt = result["format"]
        except Exception as exc:
            used_provider = f"mock-fallback ({type(exc).__name__})"
            c_expr = None
    elif provider == "anthropic" and api_key:
        try:
            result = await _call_anthropic(
                _build_prompt(c_code, target_line, current_invariant, witness_yaml),
                api_key,
                base_url,
                model,
            )
            c_expr = str(result.get("c_expression") or "").strip()
            explanation = str(result.get("explanation") or "").strip()
            if result.get("format") in {"c_expression", "acsl_expression"}:
                fmt = result["format"]
        except Exception as exc:
            used_provider = f"mock-fallback ({type(exc).__name__})"
            c_expr = None

    if not c_expr:
        if used_provider == f"{provider}:{model}":
            used_provider = "mock-fallback"
        c_expr, explanation = _mock_synthesize_invariant(c_code, target_line, current_invariant)

    if not explanation:
        explanation = f"Candidate invariant `{c_expr}` at line {target_line}."

    fn = function_name or "main"
    yaml_snippet = build_invariant_yaml_snippet(c_expr, file_name, target_line, function_name=fn, fmt=fmt)
    updated_witness = apply_invariant_to_witness(
        witness_yaml, c_code, c_expr, file_name, target_line, function_name=fn, fmt=fmt
    )
    lint_result = lint_witness_yaml(updated_witness, c_code=c_code, file_name=file_name)

    return RepairInvariantResponse(
        c_expression=c_expr,
        format=fmt,
        explanation=explanation,
        yaml_snippet=yaml_snippet,
        updated_witness_yaml=updated_witness,
        lint_result=lint_result,
        provider_used=used_provider,
    )
