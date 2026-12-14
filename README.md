# WitnessLens

WitnessLens is a browser-based explorer, schema linter, and loop-invariant repair tool for [SV-COMP Witness 2.0 YAML](https://gitlab.com/sosy-lab/benchmarking/sv-witnesses) files.

## What it includes

- **Side-by-side source and witness explorer** (`frontend/`): Syntax-highlighted C source pane synchronized with a step-by-step witness timeline and a live-linted YAML editor.
- **SV-COMP 2.0 schema linter** (`backend/app/witness_parser.py`): Checks `entry_type`, `metadata.format_version`, `producer`, `task`, source line bounds, expression `format` (`c_expression` / `acsl_expression`), and waypoint types (`branching`, `assumption`, `target`, `function_enter`, `function_return`), while flagging weak loop invariants.
- **Invariant repair endpoint** (`backend/app/llm_service.py`): Accepts a loop header and optional failing invariant, synthesizes a candidate C expression via OpenAI, Anthropic, Ollama, or a local deterministic fallback, wraps it in Witness 2.0 YAML, and validates the result before returning it.
- **Built-in benchmarks** (`samples/`):
  - `loop_sum_correct.c` + `loop_sum_witness.yml` (`invariant_set`)
  - `buffer_overflow_violation.c` + `buffer_overflow_witness.yml` (`violation_sequence`)
  - `broken_invariant_demo.c` + `broken_invariant_witness.yml` (weak loop invariant demo)
- **CLI tool** (`cli.py`): Inspect, validate, and repair `.c` / `.yml` pairs from the terminal.

## Repository layout

```text
.
├── backend/
│   ├── app/
│   │   ├── main.py            # FastAPI routes (/api/samples, /validate, /repair-invariant, /export)
│   │   ├── models.py          # Pydantic request/response schemas
│   │   ├── witness_parser.py  # SV-COMP 2.0 YAML parser, line tracker, and schema linter
│   │   └── llm_service.py     # OpenAI / Anthropic / Ollama client + offline fallback
│   ├── tests/
│   ├── Dockerfile
│   └── requirements.txt
├── frontend/
│   ├── src/
│   │   ├── app/               # Next.js App Router entry & layout
│   │   ├── components/        # Source viewer, timeline/YAML inspector, modals
│   │   └── types/
│   ├── Dockerfile
│   └── package.json
├── samples/                   # C benchmarks and Witness 2.0 YAML files
├── cli.py                     # Terminal inspector & validator
├── docker-compose.yml
└── .env.example
```

## Local development

### Backend

```bash
cd backend
python -m venv .venv
source .venv/bin/activate      # Windows PowerShell: .\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Run the test suite:

```bash
cd backend
pytest tests -v
```

### Frontend

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000`. API requests to `/api/*` are proxied to `http://127.0.0.1:8000` (override via `BACKEND_URL`).

## CLI

```bash
# Inspect a C file and witness pair
python cli.py inspect samples/loop_sum_correct.c samples/loop_sum_witness.yml

# Validate a witness against a C file
python cli.py validate samples/buffer_overflow_witness.yml --c-file samples/buffer_overflow_violation.c

# Synthesize or repair a loop invariant at line 22
python cli.py repair samples/broken_invariant_demo.c samples/broken_invariant_witness.yml --line 22 --current "i >= 0 && sum >= 0"
```

## LLM configuration

Copy `.env.example` to `.env` and configure any supported provider:

- `LLM_PROVIDER`: `openai`, `anthropic`, `ollama`, or `mock` (default fallback if no key is set)
- `LLM_API_KEY` (or `OPENAI_API_KEY` / `ANTHROPIC_API_KEY`)
- `LLM_MODEL` (defaults: `gpt-4o-mini`, `claude-3-5-sonnet-latest`, `llama3.1`)
- `LLM_BASE_URL` or `OLLAMA_BASE_URL`

## Docker

```bash
cp .env.example .env
docker compose up --build
```

Services expose the frontend on port `3000` and the FastAPI backend on port `8000`.
