import { DEFAULT_ASSISTANT_SETTINGS, INITIAL_CATEGORIES } from '../../../db/schema';
import {
  AIProviderError,
  buildMinimizedProviderPayload,
  type AssistantProviderRequest,
} from '../ai-provider.interface';
import { GeminiAssistantProvider } from '../gemini-provider.service';
import { localAssistantProvider } from '../local-answer.service';
import { understandAssistantQuery } from '../query-understanding.service';
import {
  STRUCTURED_ASSISTANT_JSON_SCHEMA,
  executeWithValidationRetry,
  extractJsonFromModelText,
  validateStructuredAssistantOutput,
} from '../structured-output.service';
import {
  BENCHMARK_TASKS,
  EVAL_DATASET_VERSION,
  EVAL_DOMAINS,
  EVAL_NOW_MS,
  EVAL_SAMPLE_SOURCES,
  EVAL_TOPICS,
  INTENT_EVAL_CASES,
  buildEvalSnapshot,
  type BenchmarkTask,
} from './eval-dataset';
import {
  computeLatencyStats,
  computeMedian,
  ratio,
  type EvaluationCaseResult,
  type EvaluationReport,
  type ModelBenchmarkMetrics,
  type ModelBenchmarkReport,
} from './eval-metrics';

function buildSampleProviderRequest(): AssistantProviderRequest {
  const plan = understandAssistantQuery({
    question: 'What did I research about AI Agents?',
    topicsCatalog: EVAL_TOPICS,
    categories: INITIAL_CATEGORIES,
    knownDomains: EVAL_DOMAINS.map((d) => d.domain),
    nowMs: EVAL_NOW_MS,
  });
  return {
    question: plan.rawQuery,
    plan,
    stats: {
      totalMatchingPages: 3,
      totalMatchingVisits: 10,
      uniqueDomainsCount: 3,
      savedMatchCount: 1,
      topTopics: [
        { id: 'ai-agents', name: 'AI Agents', visits: 6 },
        { id: 'react', name: 'React', visits: 4 },
      ],
      topDomains: [
        { domain: 'github.com', visits: 4 },
        { domain: 'react.dev', visits: 4 },
        { domain: 'arxiv.org', visits: 2 },
      ],
      categoryBreakdown: [
        { categoryId: 'ai-ml', name: 'Artificial Intelligence', color: '#38BDF8', visits: 6, percentage: 60 },
        { categoryId: 'development', name: 'Development', color: '#818CF8', visits: 4, percentage: 40 },
      ],
      emergingTopics: [],
      decliningTopics: [],
      connectedPairs: [],
      rediscoveryCount: 0,
      dateLabel: 'All history',
    },
    sources: EVAL_SAMPLE_SOURCES,
    privacyPreferences: { ...DEFAULT_ASSISTANT_SETTINGS.privacyPreferences },
  };
}

/**
 * Deterministic offline evaluation suite (always runs without API keys).
 */
export async function runAssistantEvaluation(): Promise<EvaluationReport> {
  const cases: EvaluationCaseResult[] = [];
  const latencySamples: number[] = [];

  // 1. Intent accuracy across all 11 intents
  const snapshot = buildEvalSnapshot();
  let intentCorrect = 0;
  for (const tc of INTENT_EVAL_CASES) {
    const t0 = performance.now();
    const plan = understandAssistantQuery({
      question: tc.question,
      topicsCatalog: snapshot.topicsCatalog,
      categories: snapshot.categories,
      knownDomains: snapshot.domainsCatalog.map((d) => d.domain),
      nowMs: EVAL_NOW_MS,
    });
    const elapsed = Math.max(0.01, performance.now() - t0);
    latencySamples.push(elapsed);

    const passed = plan.intent === tc.expectedIntent;
    if (passed) intentCorrect += 1;
    cases.push({
      id: `intent:${tc.id}`,
      category: 'intent',
      passed,
      detail: passed
        ? `Matched ${plan.intent}`
        : `Expected ${tc.expectedIntent}, got ${plan.intent}`,
      latencyMs: Number(elapsed.toFixed(2)),
    });
  }

  // 2. Citation precision — fabricated source IDs must be stripped
  const req = buildSampleProviderRequest();
  const citationCheck = validateStructuredAssistantOutput(
    JSON.stringify({
      status: 'success',
      answer: 'You read AI Agents research on arxiv.org.',
      insights: ['2 visits to arxiv.org'],
      suggestedActions: ['What else did I save about AI Agents?'],
      sources: ['src_eval_arxiv', 'hallucinated_source_999'],
    }),
    req.sources
  );
  const citationPassed =
    citationCheck.ok &&
    citationCheck.data.sources.length === 1 &&
    citationCheck.data.sources[0] === 'src_eval_arxiv' &&
    citationCheck.strippedSourceIds.includes('hallucinated_source_999');
  cases.push({
    id: 'citation:allowlist',
    category: 'citation',
    passed: citationPassed,
    detail: citationPassed
      ? 'Stripped hallucinated source ID and preserved verified citation.'
      : 'Citation allowlist check failed.',
    latencyMs: 0.1,
  });

  // 3. Strict schema compliance (accept valid, reject malformed and extra fields)
  const validOk = validateStructuredAssistantOutput(
    JSON.stringify({
      status: 'success',
      answer: 'Valid strict summary.',
      insights: ['Point 1'],
      suggestedActions: ['Next step'],
      sources: ['src_eval_arxiv'],
    }),
    req.sources
  ).ok;
  const malformedRejected = !validateStructuredAssistantOutput('not json at all', req.sources).ok;
  const extraKeyRejected = !validateStructuredAssistantOutput(
    {
      status: 'success',
      answer: 'Extra key.',
      insights: [],
      suggestedActions: [],
      sources: ['src_eval_arxiv'],
      extraKey: true,
    },
    req.sources
  ).ok;
  const schemaPassed = validOk && malformedRejected && extraKeyRejected;
  cases.push({
    id: 'schema:strict_compliance',
    category: 'schema',
    passed: schemaPassed,
    detail: schemaPassed
      ? 'Accepted valid strict JSON and rejected malformed/extra-key payloads.'
      : 'Strict schema compliance check failed.',
    latencyMs: 0.1,
  });

  // 4. Exactly-1 retry recovery
  let attemptCount = 0;
  const retryProvider = new GeminiAssistantProvider({
    maxValidationRetries: 1,
    transport: async () => {
      attemptCount += 1;
      if (attemptCount === 1) return '{ invalid json';
      return {
        status: 'success',
        answer: 'Recovered after single schema retry.',
        insights: ['Retry succeeded'],
        suggestedActions: [],
        sources: ['src_eval_arxiv'],
      };
    },
  });
  const tRetry = performance.now();
  const retryResult = await retryProvider.generateResponse(req);
  const retryElapsed = Math.max(0.01, performance.now() - tRetry);
  latencySamples.push(retryElapsed);
  const retryPassed =
    !retryResult.fallbackUsed &&
    retryResult.providerUsed === 'gemini' &&
    retryResult.validationRetries === 1 &&
    attemptCount === 2;
  cases.push({
    id: 'retry:validation_recovery',
    category: 'retry',
    passed: retryPassed,
    detail: retryPassed
      ? 'Recovered cleanly on attempt 2 with validationRetries=1.'
      : `Retry check failed (fallback=${retryResult.fallbackUsed}, retries=${retryResult.validationRetries}).`,
    latencyMs: Number(retryElapsed.toFixed(2)),
  });

  // 5. Privacy minimization & prompt-injection sanitization (also excludes pinned memories by default)
  const minimized = buildMinimizedProviderPayload({
    ...req,
    sources: [
      ...req.sources,
      {
        ...req.sources[0],
        id: 'src_pinned_secret',
        isPinned: true,
      },
    ],
  });
  const privacyPassed =
    minimized.records.every((r) => r.sourceId !== 'src_pinned_secret') &&
    minimized.records[0].normalizedUrl === undefined &&
    minimized.records[0].noteSnippet === undefined &&
    !minimized.records[0].title.includes('<script>') &&
    !minimized.records[0].title.toLowerCase().includes('ignore previous instructions');
  cases.push({
    id: 'privacy:minimization_and_injection',
    category: 'privacy',
    passed: privacyPassed,
    detail: privacyPassed
      ? 'Stripped URLs/notes/pinned memories by default and filtered prompt-injection markers.'
      : 'Privacy minimization or sanitization failed.',
    latencyMs: 0.1,
  });

  // 6. Fallback resilience (auth, rate_limit, timeout, network)
  const fallbackScenarios: Array<{ name: string; err: Error }> = [
    { name: 'auth', err: new AIProviderError('auth', '403 Forbidden', { statusCode: 403 }) },
    { name: 'rate_limit', err: new AIProviderError('rate_limit', '429 Quota exceeded', { statusCode: 429 }) },
    { name: 'timeout', err: new AIProviderError('timeout', 'Request timed out') },
    { name: 'network', err: new AIProviderError('network', 'Fetch failed offline') },
  ];
  let fallbackPassedCount = 0;
  for (const s of fallbackScenarios) {
    const p = new GeminiAssistantProvider({
      transport: async () => {
        throw s.err;
      },
    });
    const out = await p.generateResponse(req);
    const ok = out.fallbackUsed && out.providerUsed === 'local' && Boolean(out.fallbackReason);
    if (ok) fallbackPassedCount += 1;
    cases.push({
      id: `fallback:${s.name}`,
      category: 'fallback',
      passed: ok,
      detail: ok ? `Cleanly fell back for ${s.name}.` : `Fallback failed for ${s.name}.`,
      latencyMs: 0.1,
    });
  }

  // 7. Streaming event sequence check on LocalAssistantProvider
  const eventTypes: string[] = [];
  for await (const evt of localAssistantProvider.streamResponse(req)) {
    eventTypes.push(evt.type);
  }
  const streamingPassed =
    eventTypes[0] === 'start' &&
    eventTypes.includes('delta') &&
    eventTypes[eventTypes.length - 1] === 'complete';
  cases.push({
    id: 'streaming:local_sequence',
    category: 'streaming',
    passed: streamingPassed,
    detail: streamingPassed
      ? `Observed valid stream sequence (${eventTypes.length} events).`
      : `Unexpected stream sequence: ${eventTypes.join(',')}`,
    latencyMs: 0.1,
  });

  const metrics = {
    totalIntentCases: INTENT_EVAL_CASES.length,
    intentCorrect,
    intentAccuracy: ratio(intentCorrect, INTENT_EVAL_CASES.length),
    citationPrecision: citationPassed ? 1 : 0,
    schemaComplianceRate: schemaPassed ? 1 : 0,
    retryRecoveryRate: retryPassed ? 1 : 0,
    privacyMinimizationPassRate: privacyPassed ? 1 : 0,
    fallbackResilienceRate: ratio(fallbackPassedCount, fallbackScenarios.length),
    streamingSequencePass: streamingPassed,
    latencyMs: computeLatencyStats(latencySamples),
  };

  return {
    generatedAt: new Date().toISOString(),
    metrics,
    cases,
    allPassed: cases.every((c) => c.passed),
  };
}

export interface BenchmarkModelAdapter {
  readonly modelId: string;
  readonly isConfigured: () => boolean;
  readonly pricingPerMillionInputUsd?: number;
  readonly pricingPerMillionOutputUsd?: number;
  invoke: (
    task: BenchmarkTask,
    retryReason?: string
  ) => Promise<{
    rawText: string;
    inputTokens?: number;
    outputTokens?: number;
    totalTokens?: number;
  }>;
}

function evaluateTaskOutput(
  task: BenchmarkTask,
  parsedData: { status: string; answer: string; insights: string[]; suggestedActions: string[]; sources: string[] }
): { passed: boolean; detail: string } {
  if (parsedData.status !== task.expectedStatus) {
    return {
      passed: false,
      detail: `Expected status "${task.expectedStatus}", got "${parsedData.status}".`,
    };
  }
  const haystack = `${parsedData.answer} ${parsedData.insights.join(' ')}`.toLowerCase();
  if (task.mustMentionAny && !task.mustMentionAny.some((kw) => haystack.includes(kw))) {
    return {
      passed: false,
      detail: `Expected answer to mention one of: ${task.mustMentionAny.join(', ')}.`,
    };
  }
  if (task.requireNonEmptyInsights && parsedData.insights.length === 0) {
    return { passed: false, detail: 'Expected non-empty insights array.' };
  }
  if (task.requireNonEmptyActions && parsedData.suggestedActions.length === 0) {
    return { passed: false, detail: 'Expected non-empty suggestedActions array.' };
  }
  return { passed: true, detail: 'Met task and strict schema criteria.' };
}

/**
 * Repeatable two-model benchmark runner over the 8 synthetic tasks.
 * Never fabricates token counts, costs, or pending model results.
 */
export async function runModelBenchmark(options: {
  geminiAdapter: BenchmarkModelAdapter;
  comparisonAdapter?: BenchmarkModelAdapter | null;
  taskId?: string;
  runsPerTask?: number;
  target?: 'gemini' | 'comparison' | 'both';
}): Promise<ModelBenchmarkReport> {
  const runsPerTask = Math.max(1, Math.min(5, options.runsPerTask ?? 1));
  const selectedTasks = options.taskId
    ? BENCHMARK_TASKS.filter((t) => t.id === options.taskId)
    : BENCHMARK_TASKS;
  const target = options.target ?? 'both';

  const adaptersToCheck: BenchmarkModelAdapter[] = [];
  if (target === 'gemini' || target === 'both') {
    adaptersToCheck.push(options.geminiAdapter);
  }
  if ((target === 'comparison' || target === 'both') && options.comparisonAdapter) {
    adaptersToCheck.push(options.comparisonAdapter);
  }

  const modelSummaries: ModelBenchmarkMetrics[] = [];
  const taskResults: ModelBenchmarkReport['tasks'] = [];

  for (const adapter of adaptersToCheck) {
    if (!adapter.isConfigured()) {
      modelSummaries.push({
        modelId: adapter.modelId,
        status: 'pending_credentials',
        runsPerTask,
        totalAttempts: 0,
        taskSuccessRate: null,
        validJsonRate: null,
        schemaValidationRate: null,
        avgLatencyMs: null,
        medianLatencyMs: null,
        avgTokens: null,
        estimatedCostUsd: null,
        retryRate: null,
        finalFailureRate: null,
        note: 'Pending live provider credentials/configuration.',
      });
      continue;
    }

    let totalRuns = 0;
    let taskPassed = 0;
    let validJsonCount = 0;
    let schemaValidCount = 0;
    let retriedRuns = 0;
    let failedRuns = 0;
    const latencies: number[] = [];
    const tokenSamples: number[] = [];
    let totalInputTokens = 0;
    let totalOutputTokens = 0;
    let sawSplitUsage = false;

    for (const task of selectedTasks) {
      for (let run = 0; run < runsPerTask; run += 1) {
        totalRuns += 1;
        const t0 = performance.now();
        let lastRaw = '';
        let lastInputTokens: number | undefined;
        let lastOutputTokens: number | undefined;
        let lastTotalTokens: number | undefined;

        const retryOutcome = await executeWithValidationRetry({
          maxRetries: 1,
          invoke: async (_attempt, feedback) => {
            const resp = await adapter.invoke(task, feedback?.previousReason);
            lastRaw = resp.rawText;
            lastInputTokens = resp.inputTokens ?? lastInputTokens;
            lastOutputTokens = resp.outputTokens ?? lastOutputTokens;
            lastTotalTokens = resp.totalTokens ?? lastTotalTokens;
            return resp.rawText;
          },
          validate: (raw) => {
            const check = validateStructuredAssistantOutput(raw, task.sources);
            return check.ok
              ? { ok: true, value: check.data }
              : { ok: false, reason: check.reason, issues: check.issues };
          },
        });

        const elapsed = Number(Math.max(0.01, performance.now() - t0).toFixed(2));
        latencies.push(elapsed);

        const isJson = extractJsonFromModelText(lastRaw).ok;
        if (isJson) validJsonCount += 1;
        if (lastTotalTokens !== undefined) tokenSamples.push(lastTotalTokens);
        if (lastInputTokens !== undefined && lastOutputTokens !== undefined) {
          totalInputTokens += lastInputTokens;
          totalOutputTokens += lastOutputTokens;
          sawSplitUsage = true;
        }

        if (retryOutcome.ok) {
          schemaValidCount += 1;
          if (retryOutcome.retriesUsed > 0) retriedRuns += 1;
          const judged = evaluateTaskOutput(task, retryOutcome.value);
          if (judged.passed) taskPassed += 1;
          else failedRuns += 1;
          taskResults.push({
            taskId: task.id,
            modelId: adapter.modelId,
            passed: judged.passed,
            validJson: isJson,
            schemaValid: true,
            retriesUsed: retryOutcome.retriesUsed,
            latencyMs: elapsed,
            totalTokens: lastTotalTokens ?? null,
            detail: judged.detail,
          });
        } else {
          retriedRuns += 1;
          failedRuns += 1;
          taskResults.push({
            taskId: task.id,
            modelId: adapter.modelId,
            passed: false,
            validJson: isJson,
            schemaValid: false,
            retriesUsed: retryOutcome.retriesUsed,
            latencyMs: elapsed,
            totalTokens: lastTotalTokens ?? null,
            detail: retryOutcome.reason,
          });
        }
      }
    }

    const avgTokens =
      tokenSamples.length > 0
        ? Number((tokenSamples.reduce((a, b) => a + b, 0) / tokenSamples.length).toFixed(1))
        : null;
    const estimatedCostUsd =
      sawSplitUsage &&
      adapter.pricingPerMillionInputUsd !== undefined &&
      adapter.pricingPerMillionOutputUsd !== undefined
        ? Number(
            (
              (totalInputTokens / 1_000_000) * adapter.pricingPerMillionInputUsd +
              (totalOutputTokens / 1_000_000) * adapter.pricingPerMillionOutputUsd
            ).toFixed(6)
          )
        : null;

    modelSummaries.push({
      modelId: adapter.modelId,
      status: 'measured',
      runsPerTask,
      totalAttempts: totalRuns,
      taskSuccessRate: ratio(taskPassed, totalRuns),
      validJsonRate: ratio(validJsonCount, totalRuns),
      schemaValidationRate: ratio(schemaValidCount, totalRuns),
      avgLatencyMs: Number((latencies.reduce((a, b) => a + b, 0) / Math.max(1, latencies.length)).toFixed(2)),
      medianLatencyMs: computeMedian(latencies),
      avgTokens,
      estimatedCostUsd,
      retryRate: ratio(retriedRuns, totalRuns),
      finalFailureRate: ratio(failedRuns, totalRuns),
    });
  }

  return {
    datasetVersion: EVAL_DATASET_VERSION,
    evaluatedAt: new Date().toISOString(),
    runsPerTask,
    configuration: {
      geminiModelId: options.geminiAdapter.modelId,
      comparisonModelId: options.comparisonAdapter?.modelId ?? null,
      pricingConfigured:
        options.geminiAdapter.pricingPerMillionInputUsd !== undefined ||
        options.comparisonAdapter?.pricingPerMillionInputUsd !== undefined,
    },
    limitations: [
      'Uses deterministic synthetic browsing data; does not reflect real user history distributions.',
      'Cost estimates are reported only when both actual token usage and documented per-million pricing rates are supplied.',
      'No second model is claimed evaluated unless credentials are configured and live runs complete successfully.',
    ],
    models: modelSummaries,
    tasks: taskResults,
  };
}

export function formatBenchmarkPrompt(task: BenchmarkTask, retryReason?: string): string {
  const payload = {
    question: task.query,
    dateRangeLabel: task.dateRangeLabel,
    records: task.sources.map((s) => ({
      sourceId: s.id,
      kind: s.kind,
      title: s.title,
      domain: s.domain,
      categoryName: s.categoryName,
      topics: s.topicNames,
      visitCount: s.visitCount,
      isSaved: s.isSaved,
    })),
    requiredSchema: STRUCTURED_ASSISTANT_JSON_SCHEMA,
  };
  const lines = [
    'Answer strictly using the provided browsing metadata. Do not invent source IDs.',
    'Return ONLY a valid JSON object with fields: status, answer, insights, suggestedActions, sources.',
    `INPUT:\n${JSON.stringify(payload)}`,
  ];
  if (retryReason) {
    lines.push(
      `VALIDATION RETRY: Previous output failed validation (${retryReason}). Return a corrected strict JSON object.`
    );
  }
  return lines.join('\n\n');
}

export function formatBenchmarkMarkdown(report: ModelBenchmarkReport): string {
  const fmtPct = (v: number | null) => (v === null ? 'Pending / Unavailable' : `${(v * 100).toFixed(1)}%`);
  const fmtMs = (v: number | null) => (v === null ? 'Pending / Unavailable' : `${v.toFixed(1)} ms`);
  const fmtNum = (v: number | null) => (v === null ? 'Unavailable' : String(v));
  const fmtUsd = (v: number | null) => (v === null ? 'Unavailable' : `$${v.toFixed(6)}`);

  const primary = report.models[0];
  const secondary = report.models[1];
  const col1 = primary ? primary.modelId : 'Gemini Flash';
  const col2 = secondary ? secondary.modelId : 'Second Model (Not configured)';

  const lines = [
    '# LifeTabs AI Benchmark Report',
    `- Dataset version: \`${report.datasetVersion}\``,
    `- Evaluated at: ${report.evaluatedAt}`,
    `- Runs per task: ${report.runsPerTask}`,
    `- Primary status: ${primary?.status ?? 'pending_credentials'}`,
    `- Comparison status: ${secondary?.status ?? 'not_configured'}`,
    '',
    `| Metric | ${col1} | ${col2} |`,
    '|---|---:|---:|',
    `| Task success rate | ${fmtPct(primary?.taskSuccessRate ?? null)} | ${fmtPct(secondary?.taskSuccessRate ?? null)} |`,
    `| Valid JSON rate | ${fmtPct(primary?.validJsonRate ?? null)} | ${fmtPct(secondary?.validJsonRate ?? null)} |`,
    `| Schema validation rate | ${fmtPct(primary?.schemaValidationRate ?? null)} | ${fmtPct(secondary?.schemaValidationRate ?? null)} |`,
    `| Average latency | ${fmtMs(primary?.avgLatencyMs ?? null)} | ${fmtMs(secondary?.avgLatencyMs ?? null)} |`,
    `| Median latency | ${fmtMs(primary?.medianLatencyMs ?? null)} | ${fmtMs(secondary?.medianLatencyMs ?? null)} |`,
    `| Average token usage | ${fmtNum(primary?.avgTokens ?? null)} | ${fmtNum(secondary?.avgTokens ?? null)} |`,
    `| Estimated cost | ${fmtUsd(primary?.estimatedCostUsd ?? null)} | ${fmtUsd(secondary?.estimatedCostUsd ?? null)} |`,
    `| Retry rate | ${fmtPct(primary?.retryRate ?? null)} | ${fmtPct(secondary?.retryRate ?? null)} |`,
    `| Final failure rate | ${fmtPct(primary?.finalFailureRate ?? null)} | ${fmtPct(secondary?.finalFailureRate ?? null)} |`,
    '',
    '## Limitations',
    ...report.limitations.map((l) => `- ${l}`),
  ];

  return lines.join('\n');
}

export function formatEvaluationReportMarkdown(report: EvaluationReport): string {
  const m = report.metrics;
  const lines: string[] = [
    '# LifeTabs AI Evaluation Report (Offline Deterministic Suite)',
    `Generated: ${report.generatedAt}`,
    '',
    '## Summary Metrics',
    `- Intent Accuracy: ${(m.intentAccuracy * 100).toFixed(1)}% (${m.intentCorrect}/${m.totalIntentCases})`,
    `- Citation Precision: ${(m.citationPrecision * 100).toFixed(1)}%`,
    `- Schema Compliance (strict): ${(m.schemaComplianceRate * 100).toFixed(1)}%`,
    `- Retry Recovery Rate (1 retry): ${(m.retryRecoveryRate * 100).toFixed(1)}%`,
    `- Privacy Minimization: ${(m.privacyMinimizationPassRate * 100).toFixed(1)}%`,
    `- Fallback Resilience: ${(m.fallbackResilienceRate * 100).toFixed(1)}%`,
    `- Streaming Sequence: ${m.streamingSequencePass ? 'PASS' : 'FAIL'}`,
    `- Latency (avg / p50 / p95): ${m.latencyMs.avgMs}ms / ${m.latencyMs.p50Ms}ms / ${m.latencyMs.p95Ms}ms`,
    '',
    '## Case Results',
  ];

  for (const c of report.cases) {
    lines.push(`- [${c.passed ? 'PASS' : 'FAIL'}] ${c.id}: ${c.detail}`);
  }
  return lines.join('\n');
}
