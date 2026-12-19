import { List, Network, RotateCcw, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import { INITIAL_CATEGORIES } from '../../db/schema';
import { extractFocusNeighborhood } from '../../services/universe/universe-interaction.service';
import type {
  UniverseGraphData,
  UniverseGraphFilter,
  UniverseNode,
  UniverseNodeDetail,
  UniverseViewMode,
} from '../../services/universe/universe.types';
import { UniverseAccessibleList } from './UniverseAccessibleList';
import { UniverseCanvas } from './UniverseCanvas';
import { UniverseControls } from './UniverseControls';
import { UniverseDetailPanel } from './UniverseDetailPanel';
import { UniverseSearch } from './UniverseSearch';

interface UniversePageProps {
  graph: UniverseGraphData | null;
  loading: boolean;
  filter: UniverseGraphFilter;
  selectedNodeId: string | null;
  selectedNodeDetail: UniverseNodeDetail | null;
  loadingDetail: boolean;
  hoveredNodeId: string | null;
  focusNodeId: string | null;
  viewMode: UniverseViewMode;
  reducedMotion: boolean;
  totalStoredVisitsCount: number;
  onChangeFilter: (partial: Partial<UniverseGraphFilter>) => void;
  onResetFilters: () => void;
  onSelectNode: (nodeId: string | null) => void;
  onHoverNode: (nodeId: string | null) => void;
  onSetFocusNode: (nodeId: string | null) => void;
  onChangeViewMode: (mode: UniverseViewMode) => void;
  onOpenMemoryDetail: (normalizedUrl: string) => void;
  onOpenDomainDetail: (domain: string) => void;
  onGoToToday: () => void;
}

export function UniversePage({
  graph,
  loading,
  filter,
  selectedNodeId,
  selectedNodeDetail,
  loadingDetail,
  hoveredNodeId,
  focusNodeId,
  viewMode,
  reducedMotion,
  totalStoredVisitsCount,
  onChangeFilter,
  onResetFilters,
  onSelectNode,
  onHoverNode,
  onSetFocusNode,
  onChangeViewMode,
  onOpenMemoryDetail,
  onOpenDomainDetail,
  onGoToToday,
}: UniversePageProps) {
  const [centerTarget, setCenterTarget] = useState<{ nodeId: string; nonce: number } | null>(null);

  const displayGraph = useMemo(() => {
    if (!graph) return null;
    if (!focusNodeId) return graph;
    return extractFocusNeighborhood(graph, focusNodeId, INITIAL_CATEGORIES);
  }, [graph, focusNodeId]);

  const focusNodeLabel = useMemo(() => {
    if (!focusNodeId || !graph) return undefined;
    return graph.nodes.find((n) => n.id === focusNodeId)?.label;
  }, [focusNodeId, graph]);

  const handleSelectSearchHit = (node: UniverseNode) => {
    onSelectNode(node.id);
    setCenterTarget({ nodeId: node.id, nonce: Date.now() });
  };

  if (loading && !displayGraph) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-20 rounded-xl border border-white/[0.06] bg-[#0E1017]" />
          ))}
        </div>
        <div className="h-[540px] rounded-xl border border-white/[0.06] bg-[#0E1017]" />
      </div>
    );
  }

  const hasStoredData = totalStoredVisitsCount > 0 || (graph?.metrics.savedMemoriesCount ?? 0) > 0;
  const isEmpty = !displayGraph || displayGraph.nodes.length === 0;

  return (
    <div className="space-y-5">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-zinc-100">
            My Universe
          </h1>
          <p className="text-xs text-zinc-400 mt-0.5">
            Local knowledge graph linking your categories, topics, domains, pages, and saved memories.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {displayGraph && (
            <UniverseSearch nodes={displayGraph.nodes} onSelectHit={handleSelectSearchHit} />
          )}

          <div
            role="group"
            aria-label="Universe view mode"
            className="inline-flex rounded-lg border border-white/[0.08] bg-[#0E1017] p-0.5"
          >
            <button
              type="button"
              onClick={() => onChangeViewMode('graph')}
              aria-pressed={viewMode === 'graph'}
              className={`h-8 px-3 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                viewMode === 'graph'
                  ? 'bg-white/[0.1] text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Network className="w-3.5 h-3.5" />
              <span>Graph</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeViewMode('list')}
              aria-pressed={viewMode === 'list'}
              className={`h-8 px-3 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                viewMode === 'list'
                  ? 'bg-white/[0.1] text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>List</span>
            </button>
          </div>
        </div>
      </div>

      {/* Graph Metrics Summary Bar */}
      {displayGraph && (
        <section
          aria-label="Knowledge graph analytics"
          className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3"
        >
          <div className="rounded-xl border border-white/[0.07] bg-[#0E1017] px-3.5 py-3">
            <div className="text-[11px] text-zinc-400">Topics & Subtopics</div>
            <div className="text-base font-mono tabular-nums font-semibold text-zinc-100 mt-1">
              {displayGraph.metrics.totalTopics + displayGraph.metrics.totalSubtopics}
            </div>
            <div className="text-[11px] text-zinc-500 font-mono tabular-nums">
              {displayGraph.metrics.totalTopics} core · {displayGraph.metrics.totalSubtopics} sub
            </div>
          </div>

          <div className="rounded-xl border border-white/[0.07] bg-[#0E1017] px-3.5 py-3">
            <div className="text-[11px] text-zinc-400">Connected Domains</div>
            <div className="text-base font-mono tabular-nums font-semibold text-zinc-100 mt-1">
              {displayGraph.metrics.connectedDomains}
            </div>
            <div className="text-[11px] text-zinc-500 font-mono tabular-nums">
              {displayGraph.metrics.representedPages} key pages
            </div>
          </div>

          <div className="rounded-xl border border-white/[0.07] bg-[#0E1017] px-3.5 py-3">
            <div className="text-[11px] text-zinc-400">Saved Memories</div>
            <div className="text-base font-mono tabular-nums font-semibold text-amber-300 mt-1">
              {displayGraph.metrics.savedMemoriesCount}
            </div>
            <div className="text-[11px] text-zinc-500 font-mono tabular-nums">
              {displayGraph.metrics.totalEdges} edges
            </div>
          </div>

          <div className="rounded-xl border border-white/[0.07] bg-[#0E1017] px-3.5 py-3">
            <div className="text-[11px] text-zinc-400">Most Connected Topic</div>
            <div className="text-sm font-semibold text-zinc-100 mt-1 truncate">
              {displayGraph.metrics.mostConnectedTopic?.label ?? '—'}
            </div>
            <div className="text-[11px] text-zinc-500 font-mono tabular-nums">
              {displayGraph.metrics.mostConnectedTopic
                ? `${displayGraph.metrics.mostConnectedTopic.degree} links`
                : 'No topics'}
            </div>
          </div>

          <div className="rounded-xl border border-white/[0.07] bg-[#0E1017] px-3.5 py-3">
            <div className="text-[11px] text-zinc-400">Largest Cluster</div>
            <div className="text-sm font-semibold text-zinc-100 mt-1 truncate">
              {displayGraph.metrics.largestCluster?.label ?? '—'}
            </div>
            <div className="text-[11px] text-zinc-500 font-mono tabular-nums">
              {displayGraph.metrics.largestCluster
                ? `${displayGraph.metrics.largestCluster.nodeCount} nodes`
                : 'No clusters'}
            </div>
          </div>

          <div className="rounded-xl border border-white/[0.07] bg-[#0E1017] px-3.5 py-3">
            <div className="text-[11px] text-zinc-400">Most Active Category</div>
            <div className="text-sm font-semibold text-zinc-100 mt-1 truncate flex items-center gap-1.5">
              {displayGraph.metrics.mostActiveCategory && (
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: displayGraph.metrics.mostActiveCategory.color }}
                />
              )}
              <span className="truncate">
                {displayGraph.metrics.mostActiveCategory?.label ?? '—'}
              </span>
            </div>
            <div className="text-[11px] text-zinc-500 font-mono tabular-nums">
              {displayGraph.metrics.newlyDiscoveredConnections} new links (7d)
            </div>
          </div>
        </section>
      )}

      {/* Filter & Threshold Controls */}
      <UniverseControls
        filter={filter}
        categories={INITIAL_CATEGORIES}
        onChangeFilter={onChangeFilter}
        onResetFilters={onResetFilters}
      />

      {graph?.truncated && !focusNodeId && (
        <div className="rounded-lg border border-indigo-500/25 bg-indigo-500/[0.07] px-3.5 py-2 text-xs text-indigo-200 flex flex-wrap items-center justify-between gap-2">
          <span>
            Showing the top <span className="font-mono tabular-nums">{graph.nodes.length}</span> of{' '}
            <span className="font-mono tabular-nums">{graph.totalCandidateNodes}</span> matching nodes to keep rendering fluid.
          </span>
          <span className="text-[11px] text-indigo-300">
            Adjust date window, thresholds, or Focus Mode to drill deeper.
          </span>
        </div>
      )}

      {/* Main Graph + Inspector Split */}
      {isEmpty ? (
        <div className="rounded-xl border border-white/[0.07] bg-[#0E1017] p-12 text-center space-y-4">
          <div className="w-11 h-11 rounded-xl border border-indigo-500/25 bg-indigo-500/10 flex items-center justify-center mx-auto">
            <Sparkles className="w-5 h-5 text-indigo-400" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h2 className="text-sm font-semibold text-zinc-100">
              {hasStoredData
                ? 'No graph nodes match your current filters'
                : 'Your Universe is waiting for browsing activity'}
            </h2>
            <p className="text-xs text-zinc-400 leading-relaxed">
              {hasStoredData
                ? 'Try expanding the date range, re-enabling node types, or lowering minimum visit and strength thresholds.'
                : 'Import or sync your browser history on the Today workspace to illuminate your topics, domains, and saved memories.'}
            </p>
          </div>
          <div className="flex items-center justify-center gap-3">
            {hasStoredData ? (
              <button
                type="button"
                onClick={onResetFilters}
                className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium inline-flex items-center gap-2 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Graph Filters</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onGoToToday}
                className="h-9 px-4 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium inline-flex items-center gap-2 transition-colors"
              >
                <span>Go to Today Dashboard</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          <div className="xl:col-span-8 min-w-0">
            {viewMode === 'graph' ? (
              <UniverseCanvas
                graph={displayGraph}
                selectedNodeId={selectedNodeId}
                hoveredNodeId={hoveredNodeId}
                focusNodeId={focusNodeId}
                focusNodeLabel={focusNodeLabel}
                reducedMotion={reducedMotion}
                centerTarget={centerTarget}
                onSelectNode={onSelectNode}
                onHoverNode={onHoverNode}
                onExitFocus={() => onSetFocusNode(null)}
              />
            ) : (
              <UniverseAccessibleList
                graph={displayGraph}
                selectedNodeId={selectedNodeId}
                onSelectNode={onSelectNode}
                onFocusNode={(id) => onSetFocusNode(id)}
              />
            )}
          </div>

          <div className="xl:col-span-4 min-w-0">
            <UniverseDetailPanel
              detail={selectedNodeDetail}
              loading={loadingDetail}
              focusNodeId={focusNodeId}
              onClose={() => onSelectNode(null)}
              onSelectNode={(id) => {
                onSelectNode(id);
                setCenterTarget({ nodeId: id, nonce: Date.now() });
              }}
              onToggleFocus={onSetFocusNode}
              onOpenMemoryDetail={onOpenMemoryDetail}
              onOpenDomainDetail={onOpenDomainDetail}
            />
          </div>
        </div>
      )}
    </div>
  );
}
