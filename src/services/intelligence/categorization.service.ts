import { computeCalibratedConfidence } from './confidence.service';
import { matchDomainRule } from './domain-rules.service';
import type { ClassificationInput, ClassificationResult } from './intelligence.types';
import { classifyKeywords } from './keyword-classifier.service';

function formatList(items: string[]): string {
  const unique = Array.from(new Set(items)).slice(0, 4);
  if (unique.length === 0) return '';
  if (unique.length === 1) return unique[0];
  return `${unique.slice(0, -1).join(', ')} and ${unique[unique.length - 1]}`;
}

/**
 * Explainable local classification combining user overrides, confirmed domain priors,
 * domain rules, and page title keyword evidence.
 */
export function classifyPage(input: ClassificationInput): ClassificationResult {
  const now = Date.now();
  const domain = input.domain.trim().toLowerCase().replace(/^www\./, '');
  const title = (input.title ?? '').trim();
  const url = (input.url ?? '').trim();

  // 1. Domain excluded from intelligence processing
  if (input.manualOverride?.excludedFromIntelligence) {
    return {
      categoryId: input.manualOverride.categoryId || 'other',
      confidence: 1.0,
      method: 'manual_override',
      matchedSignals: [`excluded:${domain}`],
      reason: `${domain} is excluded from intelligence processing by user preference.`,
      classifiedAt: now,
      isManualOverride: true,
      excludedFromIntelligence: true,
    };
  }

  const keywordCandidates = classifyKeywords(title, url);
  const topKeyword = keywordCandidates[0];
  const secondKeyword = keywordCandidates[1];
  const domainMatch = matchDomainRule(domain);

  // 2. Explicit manual override takes full precedence
  if (input.manualOverride && !input.manualOverride.isConfirmed) {
    const secondary =
      topKeyword && topKeyword.categoryId !== input.manualOverride.categoryId
        ? topKeyword.categoryId
        : domainMatch && domainMatch.categoryId !== input.manualOverride.categoryId
        ? domainMatch.categoryId
        : undefined;

    return {
      categoryId: input.manualOverride.categoryId,
      secondaryCategoryId: secondary,
      confidence: computeCalibratedConfidence({
        method: 'manual_override',
        primaryKeywordScore: topKeyword?.score ?? 0,
        primaryKeywordCount: topKeyword?.matchedKeywords.length ?? 0,
        domainMatchesTitle: false,
      }),
      method: 'manual_override',
      matchedSignals: [`override:${domain}`],
      reason: `User manually assigned ${domain} to this category.`,
      classifiedAt: now,
      isManualOverride: true,
    };
  }

  // 3. Previously confirmed domain classification (when domain wasn't overridden forcefully)
  if (input.confirmedDomainCategoryId) {
    const matchingKw = keywordCandidates.find(
      (c) => c.categoryId === input.confirmedDomainCategoryId
    );
    const secondary =
      topKeyword && topKeyword.categoryId !== input.confirmedDomainCategoryId
        ? topKeyword.categoryId
        : undefined;

    return {
      categoryId: input.confirmedDomainCategoryId,
      secondaryCategoryId: secondary,
      confidence: computeCalibratedConfidence({
        method: 'confirmed_history',
        primaryKeywordScore: matchingKw?.score ?? 0,
        primaryKeywordCount: matchingKw?.matchedKeywords.length ?? 0,
        domainMatchesTitle: Boolean(matchingKw),
      }),
      method: 'confirmed_history',
      matchedSignals: [
        `confirmed:${domain}`,
        ...(matchingKw?.matchedKeywords ?? []),
      ],
      reason: `Matched previously confirmed classification for ${domain}${
        matchingKw ? ` with ${formatList(matchingKw.matchedKeywords)} keywords` : ''
      }.`,
      classifiedAt: now,
      isManualOverride: false,
    };
  }

  // 4. Domain + Title Keyword synthesis
  if (domainMatch && topKeyword) {
    // On multi-purpose domains (e.g. arxiv.org, youtube.com, reddit.com, substack.com),
    // strong title keywords (>= 2.5 score) refine or become primary category.
    const titleOverridesMultiPurpose =
      domainMatch.strength === 'multi_purpose' &&
      topKeyword.score >= 2.5 &&
      topKeyword.categoryId !== domainMatch.categoryId;

    const primaryCategoryId = titleOverridesMultiPurpose
      ? topKeyword.categoryId
      : domainMatch.categoryId;

    const secondaryCategoryId = titleOverridesMultiPurpose
      ? domainMatch.categoryId
      : topKeyword.categoryId !== domainMatch.categoryId
      ? topKeyword.categoryId
      : secondKeyword?.categoryId ?? domainMatch.secondaryCategoryId;

    const domainMatchesTitle = topKeyword.categoryId === domainMatch.categoryId;
    const confidence = computeCalibratedConfidence({
      method: 'domain_and_title',
      domainStrength: domainMatch.strength,
      primaryKeywordScore: topKeyword.score,
      primaryKeywordCount: topKeyword.matchedKeywords.length,
      secondaryKeywordScore: secondKeyword?.score ?? 0,
      domainMatchesTitle,
    });

    const kwList = formatList(topKeyword.matchedKeywords);
    return {
      categoryId: primaryCategoryId,
      secondaryCategoryId,
      confidence,
      method: 'domain_and_title',
      matchedSignals: [domainMatch.matchedPattern, ...topKeyword.matchedKeywords],
      reason: `Matched ${domainMatch.matchedPattern} domain rule and ${kwList} ${
        topKeyword.matchedKeywords.length === 1 ? 'keyword' : 'keywords'
      }.`,
      classifiedAt: now,
      isManualOverride: false,
    };
  }

  // 5. Domain rule alone
  if (domainMatch) {
    return {
      categoryId: domainMatch.categoryId,
      secondaryCategoryId: domainMatch.secondaryCategoryId,
      confidence: computeCalibratedConfidence({
        method: 'domain_rule',
        domainStrength: domainMatch.strength,
        primaryKeywordScore: 0,
        primaryKeywordCount: 0,
        domainMatchesTitle: false,
      }),
      method: 'domain_rule',
      matchedSignals: [domainMatch.matchedPattern],
      reason: `Matched domain rule for ${domainMatch.matchedPattern}.`,
      classifiedAt: now,
      isManualOverride: false,
    };
  }

  // 6. Title keyword classification (unknown domain)
  if (topKeyword) {
    const kwList = formatList(topKeyword.matchedKeywords);
    return {
      categoryId: topKeyword.categoryId,
      secondaryCategoryId: secondKeyword?.categoryId,
      confidence: computeCalibratedConfidence({
        method: 'title_keyword',
        primaryKeywordScore: topKeyword.score,
        primaryKeywordCount: topKeyword.matchedKeywords.length,
        secondaryKeywordScore: secondKeyword?.score ?? 0,
        domainMatchesTitle: false,
      }),
      method: 'title_keyword',
      matchedSignals: topKeyword.matchedKeywords,
      reason: `Matched ${kwList} ${
        topKeyword.matchedKeywords.length === 1 ? 'keyword' : 'keywords'
      } in page title.`,
      classifiedAt: now,
      isManualOverride: false,
    };
  }

  // 7. Fallback
  return {
    categoryId: 'other',
    confidence: computeCalibratedConfidence({
      method: 'fallback',
      primaryKeywordScore: 0,
      primaryKeywordCount: 0,
      domainMatchesTitle: false,
    }),
    method: 'fallback',
    matchedSignals: [],
    reason: 'No domain rule or topic keywords matched; assigned to Other.',
    classifiedAt: now,
    isManualOverride: false,
  };
}
