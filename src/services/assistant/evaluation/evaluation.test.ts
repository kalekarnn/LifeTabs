import { describe, expect, it } from 'vitest';
import { BENCHMARK_TASKS } from './eval-dataset';
import { formatBenchmarkMarkdown, runAssistantEvaluation, runModelBenchmark } from './eval-runner';

describe('Phase 11 — Reproducible AI Evaluation & Benchmarking Framework', () => {
  it('meets all deterministic quality, grounding, schema, retry, privacy, and fallback thresholds', async () => {
    const report = await runAssistantEvaluation();
    expect(report.metrics.intentAccuracy).toBeGreaterThanOrEqual(0.9);
    expect(report.metrics.citationPrecision).toBe(1);
    expect(report.metrics.schemaComplianceRate).toBe(1);
    expect(report.metrics.retryRecoveryRate).toBe(1);
    expect(report.metrics.privacyMinimizationPassRate).toBe(1);
    expect(report.metrics.fallbackResilienceRate).toBe(1);
    expect(report.metrics.streamingSequencePass).toBe(true);
    expect(report.allPassed).toBe(true);
  });

  it('includes all 8 required synthetic benchmark tasks with expected criteria and schema', () => {
    expect(BENCHMARK_TASKS).toHaveLength(8);
    const ids = new Set(BENCHMARK_TASKS.map((t) => t.id));
    expect(ids.has('summarize_recent_activity')).toBe(true);
    expect(ids.has('identify_major_interests')).toBe(true);
    expect(ids.has('identify_emerging_interests')).toBe(true);
    expect(ids.has('find_saved_memories')).toBe(true);
    expect(ids.has('recommend_next_topics')).toBe(true);
    expect(ids.has('evidence_only_answer')).toBe(true);
    expect(ids.has('insufficient_evidence')).toBe(true);
    expect(ids.has('valid_json_schema')).toBe(true);
  });

  it('runs mocked 2-model benchmark comparison and accurately marks unconfigured providers as pending', async () => {
    const pendingReport = await runModelBenchmark({
      geminiAdapter: {
        modelId: 'gemini-helium',
        isConfigured: () => false,
        invoke: async () => {
          throw new Error('Should not be called when unconfigured');
        },
      },
      comparisonAdapter: {
        modelId: 'comparison-model',
        isConfigured: () => false,
        invoke: async () => {
          throw new Error('Should not be called when unconfigured');
        },
      },
    });
    expect(pendingReport.models[0].status).toBe('pending_credentials');
    expect(pendingReport.models[0].avgTokens).toBeNull();
    expect(pendingReport.models[0].estimatedCostUsd).toBeNull();
    expect(formatBenchmarkMarkdown(pendingReport)).toContain('Pending / Unavailable');

    const mockedReport = await runModelBenchmark({
      runsPerTask: 1,
      geminiAdapter: {
        modelId: 'gemini-helium',
        isConfigured: () => true,
        invoke: async (task) => ({
          rawText: JSON.stringify({
            status: task.expectedStatus,
            answer:
              task.expectedStatus === 'insufficient_evidence'
                ? 'There is insufficient evidence in the supplied records.'
                : 'Based on your records, AI Agents and React on github.com and arxiv.org are top topics.',
            insights: task.expectedStatus === 'insufficient_evidence' ? [] : ['Top domain: github.com'],
            suggestedActions:
              task.expectedStatus === 'insufficient_evidence' ? [] : ['Explore LangGraph workflows'],
            sources: task.sources.length > 0 ? [task.sources[0].id] : [],
          }),
          inputTokens: 100,
          outputTokens: 50,
          totalTokens: 150,
        }),
      },
      comparisonAdapter: {
        modelId: 'mock-baseline',
        isConfigured: () => true,
        invoke: async (task) => ({
          rawText: JSON.stringify({
            status: task.expectedStatus,
            answer:
              task.expectedStatus === 'insufficient_evidence'
                ? 'Insufficient evidence available.'
                : 'AI Agents on arxiv.org and React on github.com.',
            insights: task.expectedStatus === 'insufficient_evidence' ? [] : ['Observed AI Agents'],
            suggestedActions:
              task.expectedStatus === 'insufficient_evidence' ? [] : ['Review saved memory'],
            sources: task.sources.length > 0 ? [task.sources[0].id] : [],
          }),
        }),
      },
    });

    expect(mockedReport.models[0].status).toBe('measured');
    expect(mockedReport.models[0].taskSuccessRate).toBe(1);
    expect(mockedReport.models[0].schemaValidationRate).toBe(1);
    expect(mockedReport.models[0].avgTokens).toBe(150);
    expect(mockedReport.models[0].estimatedCostUsd).toBeNull(); // no pricing configured
    expect(mockedReport.models[1].avgTokens).toBeNull(); // provider did not expose usage
  });
});
