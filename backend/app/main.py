from __future__ import annotations

import os
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response

from .llm_service import repair_or_suggest_invariant
from .models import (
    ParseAndLintResponse,
    RepairInvariantRequest,
    RepairInvariantResponse,
    SampleDetail,
    SampleSummary,
    ValidateRequest,
)
from .witness_parser import lint_witness_yaml

DEFAULT_SAMPLES_DIR = Path(__file__).resolve().parents[2] / "samples"
SAMPLES_DIR = Path(os.getenv("SAMPLES_DIR", str(DEFAULT_SAMPLES_DIR)))

SAMPLES_CATALOG: list[SampleSummary] = [
    SampleSummary(
        id="loop_sum_correct",
        title="Triangular Sum (Correctness Witness)",
        description="Valid SV-COMP 2.0 invariant_set proving 2*sum == n*(n+1) via an inductive loop invariant.",
        category="correctness",
        c_filename="loop_sum_correct.c",
        witness_filename="loop_sum_witness.yml",
    ),
    SampleSummary(
        id="buffer_overflow_violation",
        title="Buffer Overflow (Violation Witness)",
        description="SV-COMP 2.0 violation_sequence with assumption, function_enter, branching, and target waypoints.",
        category="violation",
        c_filename="buffer_overflow_violation.c",
        witness_filename="buffer_overflow_witness.yml",
    ),
    SampleSummary(
        id="broken_invariant_demo",
        title="Weak Loop Invariant (LLM Repair Demo)",
        description="Correctness witness with an overly weak invariant (`i >= 0 && sum >= 0`) ready for LLM repair.",
        category="repair_demo",
        c_filename="broken_invariant_demo.c",
        witness_filename="broken_invariant_witness.yml",
    ),
]

app = FastAPI(
    title="WitnessLens API",
    description="SV-COMP Witness 2.0 YAML Validator, Explorer & LLM Loop-Invariant Synthesizer",
    version="1.0.0",
)

allowed_origins = os.getenv("CORS_ORIGINS", "*").split(",")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in allowed_origins if o.strip()],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health_check() -> dict[str, str]:
    return {"status": "ok", "service": "witnesslens-backend"}


@app.get("/api/samples", response_model=list[SampleSummary])
def list_samples() -> list[SampleSummary]:
    return SAMPLES_CATALOG


@app.get("/api/samples/{sample_id}", response_model=SampleDetail)
def get_sample(sample_id: str) -> SampleDetail:
    meta = next((s for s in SAMPLES_CATALOG if s.id == sample_id), None)
    if not meta:
        raise HTTPException(status_code=404, detail=f"Sample '{sample_id}' not found.")

    c_path = SAMPLES_DIR / meta.c_filename
    w_path = SAMPLES_DIR / meta.witness_filename
    if not c_path.exists() or not w_path.exists():
        raise HTTPException(
            status_code=500,
            detail=f"Sample files missing on disk under {SAMPLES_DIR}.",
        )

    c_code = c_path.read_text(encoding="utf-8")
    witness_yaml = w_path.read_text(encoding="utf-8")
    analysis = lint_witness_yaml(witness_yaml, c_code=c_code, file_name=meta.c_filename)

    return SampleDetail(
        **meta.model_dump(),
        c_code=c_code,
        witness_yaml=witness_yaml,
        analysis=analysis,
    )


@app.post("/api/validate", response_model=ParseAndLintResponse)
def validate_witness(req: ValidateRequest) -> ParseAndLintResponse:
    return lint_witness_yaml(req.witness_yaml, c_code=req.c_code, file_name=req.file_name)


@app.post("/api/repair-invariant", response_model=RepairInvariantResponse)
async def repair_invariant_endpoint(req: RepairInvariantRequest) -> RepairInvariantResponse:
    c_lines = req.c_code.splitlines()
    if req.target_line < 1 or req.target_line > max(1, len(c_lines)):
        raise HTTPException(
            status_code=400,
            detail=f"target_line {req.target_line} is out of bounds for C source ({len(c_lines)} lines).",
        )
    return await repair_or_suggest_invariant(
        c_code=req.c_code,
        target_line=req.target_line,
        witness_yaml=req.witness_yaml,
        current_invariant=req.current_invariant,
        file_name=req.file_name,
        function_name=req.function_name,
    )


@app.post("/api/export")
def export_witness(req: ValidateRequest) -> Response:
    lint = lint_witness_yaml(req.witness_yaml, c_code=req.c_code, file_name=req.file_name)
    if not lint.valid:
        raise HTTPException(
            status_code=422,
            detail={
                "message": "Witness YAML has schema errors and cannot be exported as validated.",
                "errors": [i.model_dump() for i in lint.issues if i.severity == "error"],
            },
        )
    return Response(
        content=req.witness_yaml,
        media_type="application/x-yaml",
        headers={"Content-Disposition": 'attachment; filename="witness.yml"'},
    )
