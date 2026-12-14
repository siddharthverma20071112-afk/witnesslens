from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)
SAMPLES_DIR = Path(__file__).resolve().parents[2] / "samples"


def test_health_and_samples_endpoints():
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"

    samples = client.get("/api/samples")
    assert samples.status_code == 200
    ids = {s["id"] for s in samples.json()}
    assert ids == {"loop_sum_correct", "buffer_overflow_violation", "broken_invariant_demo"}

    detail = client.get("/api/samples/loop_sum_correct")
    assert detail.status_code == 200
    body = detail.json()
    assert body["analysis"]["valid"] is True
    assert len(body["analysis"]["loops"]) == 1


def test_repair_invariant_endpoint_mock_fallback(monkeypatch):
    monkeypatch.setenv("LLM_PROVIDER", "mock")
    c_code = (SAMPLES_DIR / "broken_invariant_demo.c").read_text(encoding="utf-8")
    witness_yaml = (SAMPLES_DIR / "broken_invariant_witness.yml").read_text(encoding="utf-8")

    resp = client.post(
        "/api/repair-invariant",
        json={
            "c_code": c_code,
            "target_line": 22,
            "witness_yaml": witness_yaml,
            "current_invariant": "i >= 0 && sum >= 0",
            "file_name": "broken_invariant_demo.c",
            "function_name": "main",
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert "2 * sum == i * (i - 1)" in data["c_expression"]
    assert data["lint_result"]["valid"] is True
    assert "loop_invariant" in data["yaml_snippet"]
    assert data["provider_used"] == "mock-fallback"


def test_export_endpoint_validation():
    c_code = (SAMPLES_DIR / "loop_sum_correct.c").read_text(encoding="utf-8")
    witness_yaml = (SAMPLES_DIR / "loop_sum_witness.yml").read_text(encoding="utf-8")

    ok = client.post(
        "/api/export",
        json={"c_code": c_code, "witness_yaml": witness_yaml, "file_name": "loop_sum_correct.c"},
    )
    assert ok.status_code == 200
    assert "attachment" in ok.headers.get("content-disposition", "")

    bad = client.post(
        "/api/export",
        json={"c_code": c_code, "witness_yaml": "not: valid: witness", "file_name": "loop_sum_correct.c"},
    )
    assert bad.status_code == 422
