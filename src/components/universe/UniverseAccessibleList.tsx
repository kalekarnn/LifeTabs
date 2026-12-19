import { Bookmark, Crosshair, Pin } from 'lucide-react';
import { useMemo, useState } from 'react';
import type {
  UniverseGraphData,
  UniverseNode,
  UniverseNodeType,
} from '../../services/universe/universe.types';

interface UniverseAccessibleListProps {
  graph: UniverseGraphData;
  selectedNodeId: string | null;
  onSelectNode: (nodeId: string) => void;
  onFocusNode: (nodeId: string) => void;
}

const TYPE_ORDER: UniverseNodeType[] = [
  'category',
  'topic',
  'subtopic',
  'domain',
  'memory',
  'page',
];

export function UniverseAccessibleList({
  graph,
  selectedNodeId,
  onSelectNode,
  onFocusNode,
}: UniverseAccessibleListProps) {
  const [groupByCluster, setGroupByCluster] = useState(true);

  const groupedByCluster = useMemo(() => {
    const map = new Map<string, UniverseNode[]>();
    for (const node of graph.nodes) {
      const list = map.get(node.clusterId) ?? [];
      list.push(node);
      map.set(node.clusterId, list);
    }
    return graph.clusters
      .map((cluster) => ({
        cluster,
        nodes: (map.get(cluster.id) ?? []).sort(
          (a, b) =>
            TYPE_ORDER.indexOf(a.type) - TYPE_ORDER.indexOf(b.type) ||
            b.visitCount - a.visitCount
        ),
      }))
      .filter((g) => g.nodes.length > 0);
  }, [graph.clusters, graph.nodes]);

  const flatNodes = useMemo(
    () =>
      [...graph.nodes].sort(
        (a, b) => b.relevanceScore - a.relevanceScore || b.visitCount - a.visitCount
      ),
    [graph.nodes]
  );

  return (
    <section
      aria-label="Accessible knowledge graph list view"
      className="rounded-xl border border-white/[0.08] bg-[#0E1017] overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-white/[0.06] flex items-center justify-between gap-3">
        <div>
          <h2 className="text-xs font-semibold text-zinc-100">
            Accessible Knowledge Graph Directory
          </h2>
          <p className="text-[11px] text-zinc-400">
            Keyboard-navigable table of all clusters, entities, and connection counts.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setGroupByCluster((v) => !v)}
          className="h-8 px-3 rounded-lg border border-white/[0.08] bg-[#090A0F] hover:bg-white/[0.04] text-xs text-zinc-200"
        >
          {groupByCluster ? 'Show Flat Table' : 'Group by Cluster'}
        </button>
      </div>

      <div className="max-h-[560px] overflow-y-auto divide-y divide-white/[0.06]">
        {groupByCluster ? (
          groupedByCluster.map(({ cluster, nodes }) => (
            <div key={cluster.id} className="p-4 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2 font-semibold text-zinc-100">
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{ backgroundColor: cluster.color }}
                  />
                  <span>{cluster.label}</span>
                </div>
                <span className="font-mono tabular-nums text-[11px] text-zinc-400">
                  {cluster.nodeCount} nodes · {cluster.totalVisits} visits
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="text-[11px] text-zinc-500 border-b border-white/[0.06]">
                      <th className="py-1.5 font-medium">Entity</th>
                      <th className="py-1.5 font-medium">Type</th>
                      <th className="py-1.5 font-medium text-right">Visits</th>
                      <th className="py-1.5 font-medium text-right">Links</th>
                      <th className="py-1.5 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.04]">
                    {nodes.map((node) => (
                      <tr
                        key={node.id}
                        className={`hover:bg-white/[0.03] ${
                          selectedNodeId === node.id ? 'bg-indigo-500/10' : ''
                        }`}
                      >
                        <td className="py-2 pr-3 max-w-[260px]">
                          <button
                            type="button"
                            onClick={() => onSelectNode(node.id)}
                            className="text-left font-medium text-zinc-200 hover:text-white inline-flex items-center gap-1.5 truncate max-w-full"
                          >
                            {node.isPinned ? (
                              <Pin className="w-3 h-3 text-amber-400 shrink-0" />
                            ) : node.isSaved ? (
                              <Bookmark className="w-3 h-3 text-indigo-400 shrink-0" />
                            ) : null}
                            <span className="truncate">{node.label}</span>
                          </button>
                        </td>
                        <td className="py-2 pr-3 text-zinc-400 capitalize">{node.type}</td>
                        <td className="py-2 pr-3 text-right font-mono tabular-nums text-zinc-300">
                          {node.visitCount}
                        </td>
                        <td className="py-2 pr-3 text-right font-mono tabular-nums text-zinc-300">
                          {node.degree}
                        </td>
                        <td className="py-2 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              onSelectNode(node.id);
                              onFocusNode(node.id);
                            }}
                            className="text-[11px] text-sky-400 hover:text-sky-300 inline-flex items-center gap-1"
                          >
                            <Crosshair className="w-3 h-3" />
                            <span>Focus</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))
        ) : (
          <div className="p-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="text-[11px] text-zinc-500 border-b border-white/[0.06]">
                  <th className="py-1.5 font-medium">Entity</th>
                  <th className="py-1.5 font-medium">Type</th>
                  <th className="py-1.5 font-medium">Cluster</th>
                  <th className="py-1.5 font-medium text-right">Visits</th>
                  <th className="py-1.5 font-medium text-right">Links</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.04]">
                {flatNodes.map((node) => (
                  <tr
                    key={node.id}
                    className={`hover:bg-white/[0.03] ${
                      selectedNodeId === node.id ? 'bg-indigo-500/10' : ''
                    }`}
                  >
                    <td className="py-2 pr-3 max-w-[260px]">
                      <button
                        type="button"
                        onClick={() => onSelectNode(node.id)}
                        className="text-left font-medium text-zinc-200 hover:text-white truncate block max-w-full"
                      >
                        {node.label}
                      </button>
                    </td>
                    <td className="py-2 pr-3 text-zinc-400 capitalize">{node.type}</td>
                    <td className="py-2 pr-3 text-zinc-400">{node.clusterLabel}</td>
                    <td className="py-2 pr-3 text-right font-mono tabular-nums text-zinc-300">
                      {node.visitCount}
                    </td>
                    <td className="py-2 text-right font-mono tabular-nums text-zinc-300">
                      {node.degree}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
