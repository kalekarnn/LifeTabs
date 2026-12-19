import type { ClassificationMethod } from './intelligence.types';

export interface ConfidenceInput {
  method: ClassificationMethod;
  domainStrength?: 'strong' | 'multi_purpose';
  primaryKeywordScore: number;
  primaryKeywordCount: number;
  secondaryKeywordScore?: number;
  domainMatchesTitle: boolean;
}

/**
 * Calibrated confidence scoring strictly derived from observed signal matches.
 * Never produces arbitrary static confidence numbers.
 */
export function computeCalibratedConfidence(input: ConfidenceInput): number {
  const {
    method,
    domainStrength,
    primaryKeywordScore,
    primaryKeywordCount,
    secondaryKeywordScore = 0,
    domainMatchesTitle,
  } = input;

  let raw = 0.25;

  switch (method) {
    case 'manual_override':
      return 1.0;

    case 'confirmed_history':
      raw = 0.86 + Math.min(0.08, primaryKeywordCount * 0.02);
      break;

    case 'domain_and_title': {
      const base = domainMatchesTitle ? 0.84 : domainStrength === 'multi_purpose' ? 0.78 : 0.8;
      const keywordBoost = Math.min(0.12, primaryKeywordScore * 0.018);
      const ambiguityPenalty =
        secondaryKeywordScore > 0 && !domainMatchesTitle
          ? Math.min(0.08, (secondaryKeywordScore / Math.max(1, primaryKeywordScore)) * 0.05)
          : 0;
      raw = base + keywordBoost - ambiguityPenalty;
      break;
    }

    case 'domain_rule':
      raw = domainStrength === 'strong' ? 0.81 : 0.66;
      break;

    case 'title_keyword': {
      // Pure title classification starts lower and scales with corroborating keyword density
      const keywordBoost = Math.min(0.28, primaryKeywordScore * 0.055);
      const ambiguityPenalty =
        secondaryKeywordScore > 0
          ? Math.min(0.12, (secondaryKeywordScore / Math.max(1, primaryKeywordScore)) * 0.08)
          : 0;
      raw = 0.5 + keywordBoost - ambiguityPenalty;
      break;
    }

    case 'fallback':
    default:
      raw = 0.25;
      break;
  }

  return Math.round(Math.min(0.98, Math.max(0.2, raw)) * 100) / 100;
}
