import { classifyPage } from './categorization.service';
import type {
  ClassificationInput,
  ClassificationResult,
  ExtractedTopic,
  InterestAnalysisReport,
} from './intelligence.types';
import type { IntelligenceProvider, InterestAnalysisContext } from './IntelligenceProvider';
import { analyzeInterestsFromRecords } from './interest-analysis.service';
import { extractTopicsFromVisit, type TopicExtractionInput } from './topic-extraction.service';

/**
 * 100% offline, deterministic IntelligenceProvider.
 * Zero network requests, zero API keys, zero external telemetry.
 */
export class LocalRuleBasedProvider implements IntelligenceProvider {
  readonly providerId = 'local-rule-based';
  readonly name = 'Local Deterministic Rules';
  readonly isLocalOnly = true;

  classifyPage(input: ClassificationInput): ClassificationResult {
    return classifyPage(input);
  }

  extractTopics(input: TopicExtractionInput): ExtractedTopic[] {
    return extractTopicsFromVisit(input);
  }

  analyzeInterests(context: InterestAnalysisContext): InterestAnalysisReport {
    return analyzeInterestsFromRecords(context);
  }
}

export const localIntelligenceProvider = new LocalRuleBasedProvider();
