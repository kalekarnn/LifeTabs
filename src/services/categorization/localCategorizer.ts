import { classifyPage } from '../intelligence/categorization.service';
import type { ClassificationResult } from '../intelligence/intelligence.types';

export function classifyVisit(domain: string, title = '', url = ''): string {
  return classifyPage({ domain, title, url }).categoryId;
}

export function classifyVisitDetailed(
  domain: string,
  title = '',
  url = ''
): ClassificationResult {
  return classifyPage({ domain, title, url });
}
