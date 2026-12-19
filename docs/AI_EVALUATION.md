# LifeTabs AI Evaluation & Benchmarking

The evaluation framework lives under `src/services/assistant/evaluation/` as a standalone Node.js/TypeScript developer tool. It is **never** imported by the Chrome Extension runtime bundle.

## Dataset

- **Version**: `1.1.0` (`eval-dataset.ts`)
- **Privacy**: 100% deterministic synthetic browsing records (zero real user browsing history).
- **Tasks (8 core benchmark tasks)**:
  1. `summarize_recent_activity` — Summarize recent browsing activity across categories.
  2. `identify_major_interests` — Identify major interests from browsing records.
  3. `identify_emerging_interests` — Identify emerging interests from recent timestamps.
  4. `find_saved_memories` — Retrieve relevant saved memories (`src_eval_arxiv`).
  5. `recommend_next_topics` — Recommend grounded next topics in `suggestedActions`.
  6. `evidence_only_answer` — Answer using strictly supplied evidence counts.
  7. `insufficient_evidence` — Return `status: "insufficient_evidence"` with empty `sources`.
  8. `valid_json_schema` — Conform strictly to the 5-field LifeTabs JSON schema.

It also runs 11 deterministic intent classification checks, citation allowlist verification, strict Zod schema rejection tests, single-retry recovery, pinned-memory/URL/note minimization checks, fallback resilience (auth, rate limit, timeout, network), and streaming event sequence validation.

## Metrics Collected

For each model and task (across `--runs N` repetitions):
- Task success rate
- Valid JSON rate
- Schema validation success rate
- Average response latency & median response latency (ms)
- Average token usage (only when reported by the provider; otherwise `Unavailable`)
- Estimated cost in USD (only when both actual split token usage and documented per-million pricing env vars are set; otherwise `Unavailable`)
- Validation retry rate
- Final failure rate

No numbers, token counts, costs, or benchmark comparisons are ever fabricated. Pending models without live credentials are reported honestly as `pending_credentials`.

## Developer Commands

```bash
# Run offline deterministic suite + full benchmark (saves JSON & Markdown to evaluation/results/)
npm run eval:ai

# Run Gemini Flash only
npm run eval:ai:gemini

# Run comparison model only (set EVAL_COMPARISON_MODEL or pass --compare-model)
npm run eval:ai:compare

# Regenerate Markdown report from saved evaluation/results/latest.json
npm run eval:ai:report

# Run a single task with 3 repetitions
npx tsx src/services/assistant/evaluation/run-eval.ts --task summarize_recent_activity --runs 3
```

## Optional Environment Variables

```bash
GEMINI_API_KEY="your_server_key"
EVAL_GEMINI_MODEL="gemini-helium"
EVAL_COMPARISON_MODEL="gemini-3.5-flash-lite"
EVAL_GEMINI_INPUT_USD_PER_1M="..."
EVAL_GEMINI_OUTPUT_USD_PER_1M="..."
```

## Output Locations

- Machine-readable JSON: `evaluation/results/latest.json`
- Human-readable Markdown comparison table: `evaluation/results/latest.md`

## Known Limitations

- Synthetic dataset does not capture all real-world browsing noise or multi-language page titles.
- Real live model comparison remains **pending** until valid provider credentials are configured and live runs complete.
- No third-party model (such as Claude Haiku) is marked evaluated unless an actual integration and verified run exist.
