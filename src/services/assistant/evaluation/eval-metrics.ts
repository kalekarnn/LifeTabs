export interface LatencyStats {
  avgMs: number;
  p50Ms: number;
  p95Ms: number;
}

export interface EvaluationMetrics {
  totalIntentCases: number;
  intentCorrect: number;
  intentAccuracy: number;
  citationPrecision: number;
  schemaComplianceRate: number;
  retryRecoveryRate: number;
  privacyMinimizationPassRate: number;
  fallbackResilienceRate: number;
  streamingSequencePass: boolean;
  latencyMs: LatencyStats;
}

export interface EvaluationCaseResult {
  id: string;
  passed: boolean;
  category: 'intent' | 'citation' | 'schema' | 'retry' | 'privacy' | 'fallback' | 'streaming';
  detail: string;
  latencyMs: number;
}

export interface EvaluationReport {
  generatedAt: string;
  metrics: EvaluationMetrics;
  cases: EvaluationCaseResult[];
  allPassed: boolean;
}

export interface ModelBenchmarkMetrics {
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

export interface ModelBenchmarkReport {
  datasetVersion: string;
  evaluatedAt: string;
  runsPerTask: number;
  configuration: {
    geminiModelId: string;
    comparisonModelId: string | null;
    pricingConfigured: boolean;
  };
  limitations: string[];
  models: ModelBenchmarkMetrics[];
  tasks: Array<{
    taskId: string;
    modelId: string;
    passed: boolean;
    validJson: boolean;
    schemaValid: boolean;
    retriesUsed: number;
    latencyMs: number;
    totalTokens: number | null;
    detail: string;
  }>;
}

export function ratio(passed: number, total: number): number {
  if (total === 0) return 1;
  return Number((passed / total).toFixed(4));
}

export function computeLatencyStats(samples: number[]): LatencyStats {
  if (samples.length === 0) return { avgMs: 0, p50Ms: 0, p95Ms: 0 };
  const sorted = [...samples].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const pick = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(p * (sorted.length - 1)))];
  return {
    avgMs: Number((sum / sorted.length).toFixed(2)),
    p50Ms: Number(pick(0.5).toFixed(2)),
    p95Ms: Number(pick(0.95).toFixed(2)),
  };
}

export function computeMedian(samples: number[]): number | null {
  if (samples.length === 0) return null;
  const sorted = [...samples].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const val = sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
  return Number(val.toFixed(2));
}
