import { BarChart3, CheckCircle2, Play, RefreshCw, Trash2, XCircle } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  DEFAULT_GEMINI_MODEL_ID,
  SUPPORTED_GEMINI_MODELS,
  type GeminiModelId,
} from '../../types/lifetabs';
import { Button } from '../ui/Button';

interface ModelMetrics {
  modelId: string;
  status: 'measured' | 'pending_credentials';
  runsPerTask: number;
  totalAttempts: number;
  taskSuccessRate: number | null;
  validJsonRate: number | null;
  schemaValidationRate: number | null;
  avgLatencyMs: number | null;
  medianLatencyMs: number | null;
  avgTokens: number | null;
  estimatedCostUsd: number | null;
  retryRate: number | null;
  finalFailureRate: number | null;
  note?: string;
}

interface TaskResult {
  taskId: string;
  modelId: string;
  passed: boolean;
  validJson: boolean;
  schemaValid: boolean;
  retriesUsed: number;
  latencyMs: number;
  totalTokens: number | null;
  detail: string;
}

interface BenchmarkReport {
  datasetVersion: string;
  evaluatedAt: string;
  runsPerTask: number;
  models: ModelMetrics[];
  tasks: TaskResult[];
}

const fmtPct = (v: number | null) =>
  v === null ? 'Pending' : `${(v * 100).toFixed(1)}%`;
const fmtMs = (v: number | null) =>
  v === null ? 'Pending' : `${Math.round(v).toLocaleString()} ms`;
const fmtNum = (v: number | null) =>
  v === null ? 'Unavailable' : v.toLocaleString();
const fmtUsd = (v: number | null) =>
  v === null ? 'Unavailable' : `$${v.toFixed(6)}`;

const TASK_LABELS: Record<string, string> = {
  summarize_recent_activity: 'Summarize recent browsing',
  identify_major_interests: 'Identify major interests',
  identify_emerging_interests: 'Identify emerging interests',
  find_saved_memories: 'Find saved memories',
  recommend_next_topics: 'Recommend next topics',
  evidence_only_answer: 'Evidence-only answer',
  insufficient_evidence: 'Insufficient evidence',
  valid_json_schema: 'Strict JSON schema',
};

export function AIBenchmarkPanel() {
  const [selectedModel, setSelectedModel] = useState<GeminiModelId>(DEFAULT_GEMINI_MODEL_ID);
  const [runsPerTask, setRunsPerTask] = useState<number>(1);
  const [reports, setReports] = useState<BenchmarkReport[]>([]);
  const [geminiConfigured, setGeminiConfigured] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [backendUnavailable, setBackendUnavailable] = useState(false);

  const fetchResults = useCallback(async () => {
    if (typeof window !== 'undefined' && !/^https?:$/.test(window.location?.protocol ?? '')) {
      setBackendUnavailable(true);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/assistant/benchmark/results', {
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) {
        setBackendUnavailable(true);
        setLoading(false);
        return;
      }
      const data = (await res.json()) as {
        ok?: boolean;
        geminiConfigured?: boolean;
        reports?: BenchmarkReport[];
      };
      setGeminiConfigured(Boolean(data.geminiConfigured));
      setReports(Array.isArray(data.reports) ? data.reports : []);
      setBackendUnavailable(false);
    } catch {
      setBackendUnavailable(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchResults();
  }, [fetchResults]);

  const handleRunBenchmark = async () => {
    if (running) return;
    setRunning(true);
    setError(null);
    try {
      const res = await fetch('/api/assistant/benchmark/run', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'LifeTabs-Client',
        },
        body: JSON.stringify({ modelId: selectedModel, runsPerTask }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        reports?: BenchmarkReport[];
      } | null;
      if (!res.ok || !data?.ok) {
        setError(data?.error || `Benchmark failed (HTTP ${res.status}).`);
        return;
      }
      if (Array.isArray(data.reports)) {
        setReports(data.reports);
      }
    } catch {
      setError('Unable to reach backend proxy to run benchmark.');
    } finally {
      setRunning(false);
    }
  };

  const handleClear = async () => {
    setError(null);
    try {
      const res = await fetch('/api/assistant/benchmark/results', {
        method: 'DELETE',
        headers: { 'X-Requested-With': 'LifeTabs-Client' },
      });
      if (res.ok) setReports([]);
    } catch {
      setError('Unable to clear saved benchmark results.');
    }
  };

  // Deduplicate measured model columns (latest run per modelId)
  const modelColumns: ModelMetrics[] = [];
  const seenModels = new Set<string>();
  const taskMap = new Map<string, Map<string, TaskResult>>();

  for (const r of reports) {
    const primary = r.models[0];
    if (!primary || seenModels.has(primary.modelId)) continue;
    seenModels.add(primary.modelId);
    modelColumns.push(primary);
    for (const t of r.tasks) {
      if (t.modelId !== primary.modelId) continue;
      if (!taskMap.has(t.taskId)) taskMap.set(t.taskId, new Map());
      if (!taskMap.get(t.taskId)!.has(primary.modelId)) {
        taskMap.get(t.taskId)!.set(primary.modelId, t);
      }
    }
  }

  const allTaskIds = Object.keys(TASK_LABELS);
  const metricRows: Array<{ label: string; render: (m: ModelMetrics) => string }> = [
    { label: 'Task success rate', render: (m) => fmtPct(m.taskSuccessRate) },
    { label: 'Valid JSON rate', render: (m) => fmtPct(m.validJsonRate) },
    { label: 'Strict schema rate', render: (m) => fmtPct(m.schemaValidationRate) },
    { label: 'Average latency', render: (m) => fmtMs(m.avgLatencyMs) },
    { label: 'Median latency', render: (m) => fmtMs(m.medianLatencyMs) },
    { label: 'Average tokens', render: (m) => fmtNum(m.avgTokens) },
    { label: 'Estimated cost', render: (m) => fmtUsd(m.estimatedCostUsd) },
    { label: 'Retry rate', render: (m) => fmtPct(m.retryRate) },
    { label: 'Final failure rate', render: (m) => fmtPct(m.finalFailureRate) },
  ];

  return (
    <div className="space-y-5">
      {/* Control Bar */}
      <div className="rounded-xl border border-white/[0.07] bg-[#0E1017] p-5 flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1 max-w-xl">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-indigo-400" />
            <h2 className="text-sm font-semibold text-zinc-100">
              AI Model Comparison & Live Benchmark
            </h2>
          </div>
          <p className="text-xs text-zinc-400 leading-relaxed">
            Runs all 8 synthetic evaluation tasks (zero real browsing history) against the server-side
            Gemini proxy. Run one model, switch models, and run again to compare side by side.
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <label htmlFor="bench-model" className="block text-[10px] font-mono uppercase tracking-wider text-zinc-500">
              Model
            </label>
            <select
              id="bench-model"
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value as GeminiModelId)}
              disabled={running}
              className="h-9 px-3 rounded-lg bg-[#11131B] border border-white/[0.1] text-xs font-mono text-zinc-100 focus:outline-none focus:border-indigo-500"
            >
              {SUPPORTED_GEMINI_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.id}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="bench-runs" className="block text-[10px] font-mono uppercase tracking-wider text-zinc-500">
              Runs / Task
            </label>
            <select
              id="bench-runs"
              value={runsPerTask}
              onChange={(e) => setRunsPerTask(Number(e.target.value))}
              disabled={running}
              className="h-9 px-3 rounded-lg bg-[#11131B] border border-white/[0.1] text-xs font-mono text-zinc-100 focus:outline-none focus:border-indigo-500"
            >
              <option value={1}>1</option>
              <option value={2}>2</option>
              <option value={3}>3</option>
            </select>
          </div>

          <Button
            variant="primary"
            onClick={() => void handleRunBenchmark()}
            disabled={running || backendUnavailable || geminiConfigured === false}
          >
            {running ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>Running 8 tasks…</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" />
                <span>Run Live Benchmark</span>
              </>
            )}
          </Button>

          {modelColumns.length > 0 && (
            <Button variant="ghost" size="sm" onClick={() => void handleClear()} disabled={running}>
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear</span>
            </Button>
          )}
        </div>
      </div>

      {backendUnavailable && (
        <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          Benchmark runner requires the local or hosted backend server proxy (`/api/assistant/benchmark/*`).
          Standalone Chrome Extension builds do not bundle server code or API keys.
        </div>
      )}

      {!backendUnavailable && geminiConfigured === false && (
        <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          `GEMINI_API_KEY` is not configured in the server environment. Add it on the server side to run live benchmarks.
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
          {error}
        </div>
      )}

      {/* Side-by-Side Comparison Table */}
      <div className="rounded-xl border border-white/[0.07] bg-[#0B0C12] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-white/[0.06] flex items-center justify-between gap-4">
          <p className="text-xs font-semibold text-zinc-100">Side-by-Side Model Comparison</p>
          <span className="text-[11px] font-mono text-zinc-500">
            Dataset v1.1.0 · {modelColumns.length} {modelColumns.length === 1 ? 'model' : 'models'} measured
          </span>
        </div>

        {loading ? (
          <div className="p-8 text-xs text-zinc-500 font-mono">Loading saved benchmark runs…</div>
        ) : modelColumns.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-medium text-zinc-200">No benchmark runs recorded yet</p>
            <p className="text-xs text-zinc-500">
              Select a Gemini model above and click <span className="text-zinc-300">Run Live Benchmark</span> to record your first measured run.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/[0.06] bg-[#0E1017]">
                  <th className="py-3 px-5 text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                    Metric
                  </th>
                  {modelColumns.map((col) => (
                    <th
                      key={col.modelId}
                      className="py-3 px-5 text-xs font-mono font-semibold text-indigo-300 text-right"
                    >
                      {col.modelId}
                    </th>
                  ))}
                  {modelColumns.length === 1 && (
                    <th className="py-3 px-5 text-xs font-mono text-zinc-500 text-right">
                      Select another model to compare
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {metricRows.map((row) => (
                  <tr key={row.label} className="hover:bg-white/[0.02]">
                    <td className="py-2.5 px-5 text-xs text-zinc-300">{row.label}</td>
                    {modelColumns.map((col) => (
                      <td
                        key={`${row.label}_${col.modelId}`}
                        className="py-2.5 px-5 text-xs font-mono tabular-nums text-zinc-100 text-right"
                      >
                        {row.render(col)}
                      </td>
                    ))}
                    {modelColumns.length === 1 && (
                      <td className="py-2.5 px-5 text-xs font-mono text-zinc-600 text-right">
                        Pending
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Per-Task Breakdown */}
      {modelColumns.length > 0 && (
        <div className="rounded-xl border border-white/[0.07] bg-[#0B0C12] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-white/[0.06]">
            <p className="text-xs font-semibold text-zinc-100">Per-Task Breakdown (8 Synthetic Tasks)</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/[0.06] bg-[#0E1017]">
                  <th className="py-2.5 px-5 text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                    Task
                  </th>
                  {modelColumns.map((col) => (
                    <th
                      key={col.modelId}
                      className="py-2.5 px-5 text-xs font-mono text-zinc-300 text-right"
                    >
                      {col.modelId}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {allTaskIds.map((taskId) => {
                  const rowMap = taskMap.get(taskId);
                  return (
                    <tr key={taskId} className="hover:bg-white/[0.02]">
                      <td className="py-2.5 px-5 text-xs text-zinc-200">
                        <div>{TASK_LABELS[taskId]}</div>
                        <div className="text-[10px] font-mono text-zinc-500">{taskId}</div>
                      </td>
                      {modelColumns.map((col) => {
                        const result = rowMap?.get(col.modelId);
                        if (!result) {
                          return (
                            <td key={col.modelId} className="py-2.5 px-5 text-xs font-mono text-zinc-600 text-right">
                              —
                            </td>
                          );
                        }
                        return (
                          <td key={col.modelId} className="py-2.5 px-5 text-right">
                            <div className="inline-flex items-center gap-1.5 text-xs font-mono tabular-nums">
                              {result.passed ? (
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                              ) : (
                                <XCircle className="w-3.5 h-3.5 text-red-400" />
                              )}
                              <span className={result.passed ? 'text-emerald-300' : 'text-red-300'}>
                                {result.passed ? 'PASS' : 'FAIL'}
                              </span>
                              <span className="text-zinc-500">
                                · {Math.round(result.latencyMs).toLocaleString()}ms
                              </span>
                              {result.totalTokens !== null && (
                                <span className="text-zinc-500">
                                  · {result.totalTokens} tok
                                </span>
                              )}
                              {result.retriesUsed > 0 && (
                                <span className="text-amber-300">
                                  · {result.retriesUsed} retry
                                </span>
                              )}
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Honest methodology note */}
      <p className="text-[11px] text-zinc-500 leading-relaxed">
        Uses deterministic synthetic browsing data (no personal history sent). Cost estimates remain
        labeled <span className="font-mono text-zinc-400">Unavailable</span> unless documented pricing
        rates are supplied on the server.
      </p>
    </div>
  );
}
