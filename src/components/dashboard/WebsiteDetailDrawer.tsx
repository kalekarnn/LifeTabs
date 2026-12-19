import { ArrowUpRight, Ban, Filter, Plus, RotateCcw, Star, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { INITIAL_CATEGORIES } from '../../db/schema';
import type { DomainDetailData } from '../../types/lifetabs';
import {
  formatDateTime,
  formatMinutes,
  formatShortDate,
  formatTimeOfDay,
} from '../shared/Formatters';
import { isSafeHttpUrl } from '../../utils/url';

interface WebsiteDetailDrawerProps {
  detail: DomainDetailData | null;
  loading: boolean;
  onClose: () => void;
  onUpdateCategory: (domain: string, categoryId: string) => Promise<void>;
  onResetOverride: (domain: string) => Promise<void>;
  onToggleExclude: (domain: string, excluded: boolean) => Promise<void>;
  onAddCustomTopic: (domain: string, topicName: string, categoryId?: string) => Promise<void>;
  onRemoveTopic: (domain: string, topicId: string) => Promise<void>;
  onToggleTopicImportant: (topicId: string, important: boolean) => Promise<void>;
  onFilterActivityByDomain: (domain: string) => void;
}

export function WebsiteDetailDrawer({
  detail,
  loading,
  onClose,
  onUpdateCategory,
  onResetOverride,
  onToggleExclude,
  onAddCustomTopic,
  onRemoveTopic,
  onToggleTopicImportant,
  onFilterActivityByDomain,
}: WebsiteDetailDrawerProps) {
  const [customTopic, setCustomTopic] = useState('');

  useEffect(() => {
    if (!detail && !loading) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [detail, loading, onClose]);

  if (!detail && !loading) return null;

  const handleAddTopic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !customTopic.trim()) return;
    await onAddCustomTopic(detail.domain.domain, customTopic.trim(), detail.domain.categoryId);
    setCustomTopic('');
  };

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-black/60 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Website analytics details"
    >
      <aside
        className="w-full max-w-lg bg-[#0B0C13] border-l border-white/[0.08] h-full overflow-y-auto p-6 space-y-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {loading && !detail ? (
          <div className="space-y-4 animate-pulse">
            <div className="h-7 w-48 rounded bg-white/[0.06]" />
            <div className="h-24 rounded-xl bg-white/[0.04]" />
            <div className="h-44 rounded-xl bg-white/[0.04]" />
          </div>
        ) : detail ? (
          <>
            {/* Header */}
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h2 className="text-lg font-semibold text-zinc-100 truncate">
                  {detail.domain.displayName}
                </h2>
                <p className="text-xs font-mono text-zinc-400 truncate mt-0.5">
                  {detail.domain.domain}
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close website detail drawer"
                className="w-8 h-8 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] flex items-center justify-center text-zinc-400 hover:text-zinc-100 transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Summary Strip */}
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-xl border border-white/[0.07] bg-[#10121B] p-3.5">
                <p className="text-[11px] text-zinc-400">Period Visits</p>
                <p className="text-lg font-semibold font-mono tabular-nums text-zinc-100 mt-1">
                  {detail.periodVisits}
                </p>
              </div>
              <div className="rounded-xl border border-white/[0.07] bg-[#10121B] p-3.5">
                <p className="text-[11px] text-zinc-400">All Stored</p>
                <p className="text-lg font-semibold font-mono tabular-nums text-zinc-100 mt-1">
                  {detail.totalStoredVisits}
                </p>
              </div>
              <div className="rounded-xl border border-white/[0.07] bg-[#10121B] p-3.5">
                <p className="text-[11px] text-zinc-400">Period Share</p>
                <p className="text-lg font-semibold font-mono tabular-nums text-zinc-100 mt-1">
                  {detail.percentageOfPeriod}%
                </p>
              </div>
            </div>

            {/* Classification Explanation & Feedback */}
            <div className="rounded-xl border border-white/[0.07] bg-[#10121B] p-4 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-zinc-400">First recorded</span>
                <span className="font-mono text-zinc-200">
                  {formatShortDate(detail.domain.firstVisitedAt)}
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-zinc-400">Last visited</span>
                <span className="font-mono text-zinc-200">
                  {formatDateTime(detail.domain.lastVisitedAt)}
                </span>
              </div>

              <div className="pt-2 border-t border-white/[0.06] space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <label
                    htmlFor="domain-category-select"
                    className="text-xs font-medium text-zinc-300"
                  >
                    Category
                  </label>
                  <div className="flex items-center gap-2">
                    <select
                      id="domain-category-select"
                      value={detail.domain.categoryId}
                      onChange={(e) =>
                        void onUpdateCategory(detail.domain.domain, e.target.value)
                      }
                      className="h-8 px-2.5 rounded-lg bg-[#090A0F] border border-white/[0.1] text-xs text-zinc-100 focus:outline-none focus:border-indigo-500"
                    >
                      {INITIAL_CATEGORIES.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.name}
                        </option>
                      ))}
                    </select>
                    {detail.classification?.isManualOverride && (
                      <button
                        type="button"
                        onClick={() => void onResetOverride(detail.domain.domain)}
                        title="Reset manual override"
                        className="h-8 px-2 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-[11px] text-zinc-300 inline-flex items-center gap-1"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reset</span>
                      </button>
                    )}
                  </div>
                </div>

                {detail.classification && (
                  <div className="text-[11px] text-zinc-400 space-y-1">
                    <p>
                      Confidence:{' '}
                      <span className="font-mono tabular-nums text-zinc-200">
                        {Math.round(detail.classification.confidence * 100)}%
                      </span>{' '}
                      · Method: {detail.classification.method.replace('_', ' ')}
                    </p>
                    <p className="text-zinc-500">{detail.classification.reason}</p>
                  </div>
                )}

                <div className="pt-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() =>
                      void onToggleExclude(
                        detail.domain.domain,
                        !detail.classification?.excludedFromIntelligence
                      )
                    }
                    className="text-[11px] text-zinc-400 hover:text-red-300 inline-flex items-center gap-1 transition-colors"
                  >
                    <Ban className="w-3 h-3" />
                    <span>
                      {detail.classification?.excludedFromIntelligence
                        ? 'Restore to intelligence'
                        : 'Exclude from intelligence'}
                    </span>
                  </button>
                </div>
              </div>
            </div>

            {/* Extracted Topics & Feedback */}
            <div className="rounded-xl border border-white/[0.07] bg-[#10121B] p-4 space-y-3">
              <div className="flex items-baseline justify-between">
                <h3 className="text-xs font-semibold text-zinc-200">Extracted Topics</h3>
                <span className="text-[11px] text-zinc-500">Star important or add custom</span>
              </div>

              {detail.topics && detail.topics.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {detail.topics.map((t) => (
                    <div
                      key={t.id}
                      className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#090A0F] px-2.5 py-1 text-xs text-zinc-200"
                    >
                      <button
                        type="button"
                        onClick={() => void onToggleTopicImportant(t.id, !t.important)}
                        aria-label={t.important ? `Unmark ${t.name}` : `Mark ${t.name} important`}
                        className={
                          t.important ? 'text-amber-300' : 'text-zinc-600 hover:text-zinc-300'
                        }
                      >
                        <Star
                          className="w-3 h-3"
                          fill={t.important ? 'currentColor' : 'none'}
                        />
                      </button>
                      <span>{t.name}</span>
                      <span className="font-mono text-[10px] text-zinc-500">{t.count}</span>
                      <button
                        type="button"
                        onClick={() => void onRemoveTopic(detail.domain.domain, t.id)}
                        aria-label={`Remove ${t.name}`}
                        className="text-zinc-500 hover:text-red-300"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-zinc-500">No topics extracted for this domain yet.</p>
              )}

              <form onSubmit={handleAddTopic} className="flex items-center gap-2 pt-1">
                <input
                  type="text"
                  value={customTopic}
                  onChange={(e) => setCustomTopic(e.target.value)}
                  placeholder="Add custom topic..."
                  aria-label="Add custom topic"
                  className="flex-1 h-8 px-2.5 rounded-lg bg-[#090A0F] border border-white/[0.08] text-xs text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500/60"
                />
                <button
                  type="submit"
                  className="h-8 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] text-xs font-medium text-zinc-200 inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </form>
            </div>

            {/* Daily Trend Chart */}
            <div className="rounded-xl border border-white/[0.07] bg-[#10121B] p-4 space-y-3">
              <div className="flex items-baseline justify-between">
                <h3 className="text-xs font-semibold text-zinc-200">Visit Trend</h3>
                <button
                  type="button"
                  onClick={() => {
                    onFilterActivityByDomain(detail.domain.domain);
                    onClose();
                  }}
                  className="text-[11px] font-medium text-indigo-400 hover:text-indigo-300 inline-flex items-center gap-1"
                >
                  <Filter className="w-3 h-3" />
                  <span>Filter activity feed</span>
                </button>
              </div>

              {detail.dailyTrend.length === 0 ? (
                <p className="text-xs text-zinc-500 py-8 text-center">
                  No daily visit trend available.
                </p>
              ) : (
                <div className="h-40 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={detail.dailyTrend}
                      margin={{ top: 4, right: 6, left: -24, bottom: 0 }}
                    >
                      <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
                      <XAxis
                        dataKey="label"
                        stroke="#52525B"
                        tick={{ fill: '#71717A', fontSize: 10 }}
                        tickLine={false}
                        axisLine={false}
                      />
                      <YAxis
                        stroke="#52525B"
                        tick={{ fill: '#71717A', fontSize: 10 }}
                        tickLine={false}
                        axisLine={false}
                        allowDecimals={false}
                      />
                      <Tooltip
                        cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                        contentStyle={{
                          backgroundColor: '#12141E',
                          borderColor: 'rgba(255,255,255,0.1)',
                          borderRadius: '8px',
                          fontSize: '11px',
                        }}
                      />
                      <Bar dataKey="visits" name="Visits" fill="#6366F1" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            {/* Recent Pages */}
            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold text-zinc-200">
                Recent Pages ({detail.recentPages.length})
              </h3>
              <div className="rounded-xl border border-white/[0.07] bg-[#10121B] divide-y divide-white/[0.05]">
                {detail.recentPages.map((page, idx) =>
                  isSafeHttpUrl(page.url) ? (
                    <a
                      key={`${page.visitKey}-${idx}`}
                      href={page.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-4 py-2.5 flex items-start justify-between gap-3 hover:bg-white/[0.03] transition-colors group"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-zinc-200 group-hover:text-indigo-300 truncate">
                          {page.title}
                        </p>
                        <p className="text-[11px] font-mono text-zinc-500 truncate mt-0.5">
                          {formatDateTime(page.visitTime)}
                        </p>
                      </div>
                      <ArrowUpRight className="w-3.5 h-3.5 text-zinc-600 group-hover:text-zinc-300 shrink-0 mt-0.5" />
                    </a>
                  ) : (
                    <div
                      key={`${page.visitKey}-${idx}`}
                      className="px-4 py-2.5 flex items-start justify-between gap-3 opacity-75"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-zinc-300 truncate">{page.title}</p>
                        <p className="text-[11px] font-mono text-zinc-500 truncate mt-0.5">
                          {formatDateTime(page.visitTime)}
                        </p>
                      </div>
                    </div>
                  )
                )}
              </div>
            </div>

            {/* Related Sessions */}
            {detail.relatedSessions.length > 0 && (
              <div className="space-y-2.5">
                <h3 className="text-xs font-semibold text-zinc-200">Related Sessions</h3>
                <div className="rounded-xl border border-white/[0.07] bg-[#10121B] divide-y divide-white/[0.05]">
                  {detail.relatedSessions.map((sess) => {
                    const spanMins = Math.max(
                      1,
                      Math.round((sess.endTime - sess.startTime) / 60_000)
                    );
                    return (
                      <div
                        key={sess.id}
                        className="px-4 py-2.5 flex items-center justify-between text-xs"
                      >
                        <span className="text-zinc-300">
                          {formatShortDate(sess.startTime)} · {formatTimeOfDay(sess.startTime)}
                        </span>
                        <span className="font-mono tabular-nums text-zinc-400">
                          {sess.visitCount} visits · ~{formatMinutes(spanMins)} est.
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        ) : null}
      </aside>
    </div>
  );
}
