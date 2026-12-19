import {
  Bookmark,
  Crosshair,
  ExternalLink,
  Globe,
  Pin,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { UniverseNodeDetail } from '../../services/universe/universe.types';
import { SiteFavicon } from '../memory/SiteFavicon';
import { formatRelativeTime, formatShortDate } from '../shared/Formatters';

interface UniverseDetailPanelProps {
  detail: UniverseNodeDetail | null;
  loading: boolean;
  focusNodeId: string | null;
  onClose: () => void;
  onSelectNode: (nodeId: string) => void;
  onToggleFocus: (nodeId: string | null) => void;
  onOpenMemoryDetail: (normalizedUrl: string) => void;
  onOpenDomainDetail: (domain: string) => void;
}

export function UniverseDetailPanel({
  detail,
  loading,
  focusNodeId,
  onClose,
  onSelectNode,
  onToggleFocus,
  onOpenMemoryDetail,
  onOpenDomainDetail,
}: UniverseDetailPanelProps) {
  if (loading && !detail) {
    return (
      <aside className="rounded-xl border border-white/[0.08] bg-[#0E1017] p-5 space-y-4 animate-pulse">
        <div className="h-5 w-40 rounded bg-white/[0.06]" />
        <div className="h-24 rounded bg-white/[0.04]" />
        <div className="h-40 rounded bg-white/[0.04]" />
      </aside>
    );
  }

  if (!detail) {
    return (
      <aside className="rounded-xl border border-white/[0.07] bg-[#0E1017] p-5 space-y-3">
        <h2 className="text-sm font-semibold text-zinc-100">Node Inspector</h2>
        <p className="text-xs text-zinc-400 leading-relaxed">
          Select any category hub, topic, subtopic, domain, page, or saved memory in the graph to inspect its connections, visit timeline, and related library records.
        </p>
        <div className="pt-2 border-t border-white/[0.06] text-[11px] text-zinc-500 space-y-1">
          <p>Tip: Drag nodes to explore clusters, or use Focus Neighborhood to isolate a topic and its sources.</p>
        </div>
      </aside>
    );
  }

  const { node, connections, activityTrend, topTopics, topDomains, topPages, savedMemories, noteContent, tags } =
    detail;
  const isFocused = focusNodeId === node.id;

  return (
    <aside
      aria-label={`Details for ${node.label}`}
      className="rounded-xl border border-white/[0.08] bg-[#0E1017] overflow-hidden flex flex-col max-h-[620px]"
    >
      {/* Header */}
      <div className="p-4 border-b border-white/[0.06] space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2.5 min-w-0">
            {node.domain ? (
              <SiteFavicon domain={node.domain} size="sm" />
            ) : (
              <span
                className="w-3 h-3 rounded-full mt-1 shrink-0"
                style={{ backgroundColor: node.categoryColor }}
              />
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider text-zinc-400">
                <span>{node.type}</span>
                <span>·</span>
                <span>{node.categoryName}</span>
                {node.isPinned && (
                  <>
                    <span>·</span>
                    <span className="text-amber-400 inline-flex items-center gap-0.5">
                      <Pin className="w-2.5 h-2.5" /> Pinned
                    </span>
                  </>
                )}
              </div>
              <h2 className="text-sm font-semibold text-zinc-100 leading-snug mt-0.5 break-words">
                {node.label}
              </h2>
              {node.domain && node.type !== 'domain' && (
                <div className="text-[11px] text-zinc-400 truncate mt-0.5">{node.domain}</div>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close inspector"
            className="p-1 rounded text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.05] shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Metrics strip */}
        <div className="grid grid-cols-3 gap-2 pt-1">
          <div className="rounded-lg border border-white/[0.06] bg-[#090A0F] px-2.5 py-1.5">
            <div className="text-[10px] text-zinc-500">Visits</div>
            <div className="text-xs font-mono tabular-nums font-semibold text-zinc-100">
              {node.visitCount}
            </div>
          </div>
          <div className="rounded-lg border border-white/[0.06] bg-[#090A0F] px-2.5 py-1.5">
            <div className="text-[10px] text-zinc-500">Connections</div>
            <div className="text-xs font-mono tabular-nums font-semibold text-zinc-100">
              {connections.length}
            </div>
          </div>
          <div className="rounded-lg border border-white/[0.06] bg-[#090A0F] px-2.5 py-1.5">
            <div className="text-[10px] text-zinc-500">Last seen</div>
            <div className="text-xs font-mono tabular-nums font-medium text-zinc-200 truncate">
              {formatRelativeTime(node.lastSeenAt)}
            </div>
          </div>
        </div>

        {/* Action row */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onToggleFocus(isFocused ? null : node.id)}
            className={`h-8 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
              isFocused
                ? 'border-sky-400/50 bg-sky-500/20 text-sky-200'
                : 'border-white/[0.08] bg-[#090A0F] text-zinc-200 hover:bg-white/[0.05]'
            }`}
          >
            <Crosshair className="w-3.5 h-3.5" />
            <span>{isFocused ? 'Exit Focus' : 'Focus Neighborhood'}</span>
          </button>

          {node.normalizedUrl && (
            <button
              type="button"
              onClick={() => onOpenMemoryDetail(node.normalizedUrl!)}
              className="h-8 px-2.5 rounded-lg border border-indigo-500/35 bg-indigo-500/15 hover:bg-indigo-500/25 text-xs font-medium text-indigo-200 inline-flex items-center gap-1.5"
            >
              <Bookmark className="w-3.5 h-3.5" />
              <span>{node.isSaved ? 'Open Memory' : 'Save / Inspect'}</span>
            </button>
          )}

          {node.type === 'domain' && node.domain && (
            <button
              type="button"
              onClick={() => onOpenDomainDetail(node.domain!)}
              className="h-8 px-2.5 rounded-lg border border-white/[0.08] bg-[#090A0F] hover:bg-white/[0.05] text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>Site Analytics</span>
            </button>
          )}

          {node.url && (
            <a
              href={node.url}
              target="_blank"
              rel="noopener noreferrer"
              className="h-8 px-2.5 rounded-lg border border-white/[0.08] bg-[#090A0F] hover:bg-white/[0.05] text-xs font-medium text-zinc-300 inline-flex items-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Open Page</span>
            </a>
          )}
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="p-4 overflow-y-auto space-y-4 text-xs">
        <div className="text-[11px] font-mono tabular-nums text-zinc-500">
          First seen {formatShortDate(node.firstSeenAt)} · Relevance {node.relevanceScore}/100 · Cluster: {node.clusterLabel}
        </div>

        {/* Personal Note & Tags if Memory/Page */}
        {noteContent && (
          <div className="rounded-lg border border-amber-500/25 bg-amber-500/[0.06] p-3 space-y-1">
            <div className="text-[11px] font-medium text-amber-300">Personal Note</div>
            <p className="text-xs text-zinc-200 leading-relaxed whitespace-pre-wrap">{noteContent}</p>
          </div>
        )}

        {tags && tags.length > 0 && (
          <div className="space-y-1">
            <div className="text-[11px] text-zinc-400">Memory Tags</div>
            <div className="text-xs text-indigo-300 font-medium">{tags.join(' · ')}</div>
          </div>
        )}

        {/* Mini Activity Trend */}
        {activityTrend.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-zinc-400">Activity Trend</div>
            <div className="h-24 w-full rounded-lg border border-white/[0.06] bg-[#090A0F] pt-2 pr-2">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={activityTrend}>
                  <XAxis
                    dataKey="label"
                    tick={{ fill: '#71717A', fontSize: 10 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis hide allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0B0C12',
                      border: '1px solid rgba(255,255,255,0.1)',
                      borderRadius: '8px',
                      fontSize: '11px',
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="visits"
                    stroke={node.categoryColor}
                    fill={`${node.categoryColor}33`}
                    strokeWidth={1.8}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* Connected Nodes in Graph */}
        {connections.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-zinc-400">
              Graph Connections ({connections.length})
            </div>
            <div className="divide-y divide-white/[0.05] rounded-lg border border-white/[0.06] bg-[#090A0F]">
              {connections.slice(0, 8).map((conn) => (
                <button
                  key={`${conn.edgeType}-${conn.node.id}`}
                  type="button"
                  onClick={() => onSelectNode(conn.node.id)}
                  className="w-full px-3 py-2 text-left hover:bg-white/[0.04] transition-colors flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-zinc-200 truncate">
                      {conn.node.label}
                    </div>
                    <div className="text-[11px] text-zinc-500 truncate">
                      {conn.node.type} · {conn.evidence}
                    </div>
                  </div>
                  <span className="text-[11px] font-mono tabular-nums text-zinc-400 shrink-0">
                    {Math.round(conn.weight * 100)}%
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Contextual Lists */}
        {topTopics.length > 0 && node.type !== 'topic' && node.type !== 'subtopic' && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-zinc-400">Top Topics</div>
            <div className="space-y-1">
              {topTopics.slice(0, 5).map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between text-xs text-zinc-300 py-0.5"
                >
                  {t.nodeId ? (
                    <button
                      type="button"
                      onClick={() => onSelectNode(t.nodeId!)}
                      className="text-indigo-300 hover:text-indigo-200 truncate text-left"
                    >
                      {t.label}
                    </button>
                  ) : (
                    <span className="truncate">{t.label}</span>
                  )}
                  <span className="font-mono tabular-nums text-zinc-500">{t.count}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {topDomains.length > 0 && node.type !== 'domain' && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-zinc-400">Top Domains</div>
            <div className="space-y-1">
              {topDomains.slice(0, 5).map((d) => (
                <div
                  key={d.domain}
                  className="flex items-center justify-between text-xs text-zinc-300 py-0.5"
                >
                  <button
                    type="button"
                    onClick={() =>
                      d.nodeId ? onSelectNode(d.nodeId) : onOpenDomainDetail(d.domain)
                    }
                    className="text-zinc-200 hover:text-white truncate text-left"
                  >
                    {d.domain}
                  </button>
                  <span className="font-mono tabular-nums text-zinc-500">{d.visits}v</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {topPages.length > 0 && node.type !== 'page' && node.type !== 'memory' && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-zinc-400">Representative Pages</div>
            <div className="space-y-1.5">
              {topPages.slice(0, 5).map((p) => (
                <button
                  key={p.normalizedUrl}
                  type="button"
                  onClick={() => onOpenMemoryDetail(p.normalizedUrl)}
                  className="w-full text-left rounded-md border border-white/[0.05] bg-[#090A0F] px-2.5 py-1.5 hover:border-indigo-500/40 transition-colors"
                >
                  <div className="text-xs text-zinc-200 truncate">{p.title}</div>
                  <div className="text-[11px] text-zinc-500 font-mono tabular-nums truncate">
                    {p.domain} · {p.visits} visits{p.isSaved ? ' · Saved' : ''}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {savedMemories.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-zinc-400">Saved Memories</div>
            <div className="space-y-1.5">
              {savedMemories.slice(0, 4).map((m) => (
                <button
                  key={m.memoryId}
                  type="button"
                  onClick={() => onOpenMemoryDetail(m.normalizedUrl)}
                  className="w-full text-left rounded-md border border-amber-500/20 bg-amber-500/[0.04] px-2.5 py-1.5 hover:border-amber-400/50 transition-colors"
                >
                  <div className="text-xs font-medium text-zinc-100 truncate">
                    {m.isPinned ? 'Pinned · ' : ''}
                    {m.title}
                  </div>
                  {m.noteSnippet && (
                    <div className="text-[11px] text-zinc-400 truncate mt-0.5">
                      {m.noteSnippet}
                    </div>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
