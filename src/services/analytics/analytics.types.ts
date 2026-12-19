export type {
  ActivityPageQuery,
  ActivityPageResult,
  BrowsingSession,
  Category,
  CategoryBreakdownItem,
  DailyStats,
  DashboardSnapshot,
  DateFilterState,
  DateRangePreset,
  Domain,
  DomainDetailData,
  DomainSortKey,
  InsightType,
  PeriodComparison,
  StructuredInsight,
  TimelinePoint,
  TopWebsiteItem,
  Visit,
} from '../../types/lifetabs';

export interface DateRangeBounds {
  start: number;
  end: number;
  prevStart: number;
  prevEnd: number;
  label: string;
  comparisonLabel: string;
  hasComparison: boolean;
  granularity: 'hourly' | 'daily';
}
