import {
  computeUniverseMetrics,
  enrichNodesWithDegreesAndClusters,
} from './universe-ranking.service';
import type {
  Category,
  UniverseEdge,
  UniverseGraphData,
  UniverseNode,
} from './universe.types';

export interface UniverseSearchHit {
  node: UniverseNode;
  score: number;
  matchReason: string;
}

export function searchUniverseNodes(
  nodes: UniverseNode[],
  rawQuery: string,
  limit = 16
): UniverseSearchHit[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return [];

  const tokens = q.split(/\s+/).filter(Boolean);
  const hits: UniverseSearchHit[] = [];

  for (const node of nodes) {
    const labelLower = node.label.toLowerCase();
    const subtitleLower = (node.subtitle ?? '').toLowerCase();
    const domainLower = (node.domain ?? '').toLowerCase();
    const catLower = node.categoryName.toLowerCase();
    const urlLower = (node.normalizedUrl ?? '').toLowerCase();
    const tagsLower = (node.tags ?? []).join(' ').toLowerCase();

    const haystack = `${labelLower} ${subtitleLower} ${domainLower} ${catLower} ${urlLower} ${tagsLower}`;
    if (!tokens.every((tok) => haystack.includes(tok))) {
      continue;
    }

    let score = node.relevanceScore * 0.25;
    let matchReason: string = node.type;

    if (labelLower === q) {
      score += 120;
      matchReason = 'Exact match';
    } else if (labelLower.startsWith(q)) {
      score += 85;
      matchReason = 'Title / label';
    } else if (labelLower.includes(q)) {
      score += 55;
      matchReason = 'Title / label';
    } else if (tagsLower.includes(q)) {
      score += 48;
      matchReason = 'Memory tag';
    } else if (domainLower.includes(q)) {
      score += 40;
      matchReason = 'Domain';
    } else if (catLower.includes(q)) {
      score += 30;
      matchReason = 'Category';
    } else {
      score += 20;
      matchReason = 'Keyword';
    }

    if (node.isPinned) score += 10;
    else if (node.isSaved) score += 6;

    hits.push({ node, score, matchReason });
  }

  return hits
    .sort((a, b) => b.score - a.score || b.node.visitCount - a.node.visitCount)
    .slice(0, limit);
}

export function getAdjacentIds(
  nodeId: string,
  edges: UniverseEdge[]
): {
  nodeIds: Set<string>;
  edgeIds: Set<string>;
} {
  const nodeIds = new Set<string>([nodeId]);
  const edgeIds = new Set<string>();

  for (const edge of edges) {
    if (edge.source === nodeId) {
      nodeIds.add(edge.target);
      edgeIds.add(edge.id);
    } else if (edge.target === nodeId) {
      nodeIds.add(edge.source);
      edgeIds.add(edge.id);
    }
  }

  return { nodeIds, edgeIds };
}

export function extractFocusNeighborhood(
  graph: UniverseGraphData,
  focusNodeId: string,
  categories: Category[]
): UniverseGraphData {
  const focusNode = graph.nodes.find((n) => n.id === focusNodeId);
  if (!focusNode) return graph;

  const hop1 = getAdjacentIds(focusNodeId, graph.edges);
  const includedNodeIds = new Set<string>(hop1.nodeIds);

  // For higher-level hubs (category, topic, domain), include 2nd-hop saved memories & subtopics
  // connected through direct neighbors so Focus Mode reveals rich context without crowding.
  if (focusNode.type === 'category' || focusNode.type === 'topic' || focusNode.type === 'domain') {
    const hop1TopicsAndPages = new Set(
      graph.nodes
        .filter(
          (n) =>
            hop1.nodeIds.has(n.id) &&
            (n.type === 'topic' || n.type === 'subtopic' || n.type === 'page')
        )
        .map((n) => n.id)
    );

    for (const edge of graph.edges) {
      if (
        (edge.type === 'topic_relates_to_topic' || edge.type === 'page_saved_as_memory') &&
        (hop1TopicsAndPages.has(edge.source) || hop1TopicsAndPages.has(edge.target))
      ) {
        includedNodeIds.add(edge.source);
        includedNodeIds.add(edge.target);
      }
    }
  }

  const subNodes = graph.nodes.filter((n) => includedNodeIds.has(n.id));
  const subEdges = graph.edges.filter(
    (e) => includedNodeIds.has(e.source) && includedNodeIds.has(e.target)
  );

  const catMap = new Map(categories.map((c) => [c.id, c]));
  const { nodes: enrichedNodes, clusters } = enrichNodesWithDegreesAndClusters(
    subNodes,
    subEdges,
    catMap
  );

  return {
    nodes: enrichedNodes,
    edges: subEdges,
    clusters,
    metrics: computeUniverseMetrics(enrichedNodes, subEdges, clusters),
    truncated: false,
    totalCandidateNodes: enrichedNodes.length,
    generatedAt: graph.generatedAt,
  };
}

export function computeCenterTransform(
  width: number,
  height: number,
  nodeX: number,
  nodeY: number,
  scale = 1.4
): { x: number; y: number; k: number } {
  const safeScale = Math.max(0.35, Math.min(3.5, scale));
  return {
    x: width / 2 - nodeX * safeScale,
    y: height / 2 - nodeY * safeScale,
    k: safeScale,
  };
}

export function computeFitBoundsTransform(
  width: number,
  height: number,
  positions: Array<{ x: number; y: number; radius?: number }>,
  padding = 56
): { x: number; y: number; k: number } {
  if (positions.length === 0 || width <= 0 || height <= 0) {
    return { x: 0, y: 0, k: 1 };
  }

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const p of positions) {
    const r = p.radius ?? 16;
    minX = Math.min(minX, p.x - r);
    maxX = Math.max(maxX, p.x + r);
    minY = Math.min(minY, p.y - r);
    maxY = Math.max(maxY, p.y + r);
  }

  const boxW = Math.max(80, maxX - minX);
  const boxH = Math.max(80, maxY - minY);
  const availW = Math.max(120, width - padding * 2);
  const availH = Math.max(120, height - padding * 2);

  const k = Math.max(0.3, Math.min(1.35, Math.min(availW / boxW, availH / boxH)));
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;

  return {
    x: width / 2 - midX * k,
    y: height / 2 - midY * k,
    k,
  };
}
