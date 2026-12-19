import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { GoogleGenAI } from '@google/genai';
import { DEFAULT_GEMINI_MODEL_ID } from '../../../types/lifetabs';
import { STRUCTURED_ASSISTANT_JSON_SCHEMA } from '../structured-output.service';
import {
  formatBenchmarkMarkdown,
  formatBenchmarkPrompt,
  formatEvaluationReportMarkdown,
  runAssistantEvaluation,
  runModelBenchmark,
  type BenchmarkModelAdapter,
} from './eval-runner';
import type { ModelBenchmarkReport } from './eval-metrics';

function parseArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && idx + 1 < process.argv.length) {
    return process.argv[idx + 1];
  }
  return undefined;
}

function createGeminiBenchmarkAdapter(modelId: string): BenchmarkModelAdapter {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const pricingIn = process.env.EVAL_GEMINI_INPUT_USD_PER_1M
    ? Number(process.env.EVAL_GEMINI_INPUT_USD_PER_1M)
    : undefined;
  const pricingOut = process.env.EVAL_GEMINI_OUTPUT_USD_PER_1M
    ? Number(process.env.EVAL_GEMINI_OUTPUT_USD_PER_1M)
    : undefined;

  return {
    modelId,
    isConfigured: () => Boolean(apiKey),
    pricingPerMillionInputUsd: Number.isFinite(pricingIn) ? pricingIn : undefined,
    pricingPerMillionOutputUsd: Number.isFinite(pricingOut) ? pricingOut : undefined,
    invoke: async (task, retryReason) => {
      const ai = new GoogleGenAI({
        apiKey: apiKey!,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });
      const interaction = await ai.interactions.create({
        model: modelId,
        input: formatBenchmarkPrompt(task, retryReason),
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: STRUCTURED_ASSISTANT_JSON_SCHEMA as unknown as Record<string, unknown>,
        },
      });
      const usage = (interaction as { usage?: Record<string, unknown> }).usage;
      const inputTokens =
        typeof usage?.total_input_tokens === 'number' ? usage.total_input_tokens : undefined;
      const outputTokens =
        typeof usage?.total_output_tokens === 'number' ? usage.total_output_tokens : undefined;
      const totalTokens =
        typeof usage?.total_tokens === 'number'
          ? usage.total_tokens
          : inputTokens !== undefined && outputTokens !== undefined
            ? inputTokens + outputTokens
            : undefined;
      return {
        rawText: interaction.output_text ?? '',
        inputTokens,
        outputTokens,
        totalTokens,
      };
    },
  };
}

async function main() {
  const outDir = path.resolve(process.cwd(), parseArg('--out-dir') ?? 'evaluation/results');
  const jsonPath = path.join(outDir, 'latest.json');
  const mdPath = path.join(outDir, 'latest.md');
  fs.mkdirSync(outDir, { recursive: true });

  if (process.argv.includes('--report-only')) {
    if (!fs.existsSync(jsonPath)) {
      console.error(`No saved benchmark results found at ${jsonPath}. Run npm run eval:ai first.`);
      process.exitCode = 1;
      return;
    }
    const saved = JSON.parse(fs.readFileSync(jsonPath, 'utf-8')) as ModelBenchmarkReport;
    const md = formatBenchmarkMarkdown(saved);
    fs.writeFileSync(mdPath, md, 'utf-8');
    console.log(md);
    return;
  }

  const providerArg = (parseArg('--provider') ?? 'both') as
    | 'gemini'
    | 'comparison'
    | 'both'
    | 'local';
  const taskId = parseArg('--task');
  const runsPerTask = Number(parseArg('--runs') ?? '1') || 1;
  const geminiModelId = process.env.EVAL_GEMINI_MODEL || DEFAULT_GEMINI_MODEL_ID;
  const comparisonModelId =
    parseArg('--compare-model') || process.env.EVAL_COMPARISON_MODEL || undefined;

  // Always run deterministic offline evaluation suite
  const offlineReport = await runAssistantEvaluation();
  console.log(formatEvaluationReportMarkdown(offlineReport));
  if (!offlineReport.allPassed) {
    process.exitCode = 1;
  }

  if (providerArg === 'local') {
    return;
  }

  const geminiAdapter = createGeminiBenchmarkAdapter(geminiModelId);
  const comparisonAdapter = comparisonModelId
    ? createGeminiBenchmarkAdapter(comparisonModelId)
    : null;

  const benchmark = await runModelBenchmark({
    geminiAdapter,
    comparisonAdapter,
    taskId,
    runsPerTask,
    target: providerArg,
  });

  const md = formatBenchmarkMarkdown(benchmark);
  fs.writeFileSync(jsonPath, JSON.stringify(benchmark, null, 2), 'utf-8');
  fs.writeFileSync(mdPath, md, 'utf-8');
  console.log(`\n${md}`);
  console.log(`\nSaved JSON report: ${jsonPath}`);
  console.log(`Saved Markdown report: ${mdPath}`);
}

main().catch((err) => {
  console.error('AI evaluation failed:', err);
  process.exit(1);
});
