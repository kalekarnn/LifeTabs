import type {
  Category,
  UniverseClusterSummary,
  UniverseEdge,
  UniverseGraphMetrics,
  UniverseNode,
  UniverseNodeType,
} from './universe.types';

const DAY_MS = 24 * 60 * 60 * 1000;

export function computeNodeRelevanceScore(params: {
  type: UniverseNodeType;
  visitCount: number;
  lastSeenAt: number;
  pageCount: number;
  topicCount: number;
  isSaved: boolean;
  isPinned: boolean;
  isImportant?: boolean;
  now: number;
}): number {
  const {
    type,
    visitCount,
    lastSeenAt,
    pageCount,
    topicCount,
    isSaved,
    isPinned,
    isImportant,
    now,
  } = params;

  const daysSince = Math.max(0, (now - lastSeenAt) / DAY_MS);
  const recencyScore = Math.exp(-daysSince / 21) * 28;
  const freqScore = Math.min(42, Math.log1p(Math.max(1, visitCount)) * 12);
  const breadthScore = Math.min(18, Math.log1p(pageCount + topicCount) * 6.5);

  let boost = 0;
  if (isSaved) boost += 14;
  if (isPinned) boost += 10;
  if (isImportant) boost += 12;
  if (type === 'category') boost += 8;

  return Math.max(5, Math.min(100, Math.round(recencyScore + freqScore + breadthScore + boost)));
}

export function computeNodeRadius(
  type: UniverseNodeType,
  relevanceScore: number,
  visitCount: number,
  isPinned: boolean
): number {
  const norm = Math.max(0, Math.min(1, relevanceScore / 100));
  const freqBoost = Math.min(1, Math.log1p(visitCount) / 4.5);
  const blend = norm * 0.65 + freqBoost * 0.35;

  switch (type) {
    case 'category':
      return Number((19 + blend * 11).toFixed(1));
    case 'topic':
      return Number((12 + blend * 9).toFixed(1));
    case 'subtopic':
      return Number((8.5 + blend * 5.5).toFixed(1));
    case 'domain':
      return Number((10 + blend * 7).toFixed(1));
    case 'memory':
      return Number(((isPinned ? 12 : 10) + blend * 5).toFixed(1));
    case 'page':
      return Number((5.8 + blend * 4).toFixed(1));
    default:
      return 8;
  }
}

export function enrichNodesWithDegreesAndClusters(
  nodes: UniverseNode[],
  edges: UniverseEdge[],
  categoryMap: Map<string, Category>
): {
  nodes: UniverseNode[];
  clusters: UniverseClusterSummary[];
} {
  const degreeMap = new Map<string, number>();
  const weightedMap = new Map<string, number>();

  for (const edge of edges) {
    degreeMap.set(edge.source, (degreeMap.get(edge.source) ?? 0) + 1);
    degreeMap.set(edge.target, (degreeMap.get(edge.target) ?? 0) + 1);
    weightedMap.set(edge.source, (weightedMap.get(edge.source) ?? 0) + edge.weight);
    weightedMap.set(edge.target, (weightedMap.get(edge.target) ?? 0) + edge.weight);
  }

  const clusterAccum = new Map<
    string,
    {
      id: string;
      label: string;
      categoryId: string;
      color: string;
      nodes: UniverseNode[];
      totalVisits: number;
    }
  >();

  const enrichedNodes = nodes.map((node) => {
    const degree = degreeMap.get(node.id) ?? 0;
    const weightedDegree = Number((weightedMap.get(node.id) ?? 0).toFixed(2));
    const cat = categoryMap.get(node.categoryId);
    const clusterId = `cluster:${node.categoryId || 'other'}`;
    const clusterLabel = cat?.name ?? node.categoryName ?? 'Other';
    const color = cat?.color ?? node.categoryColor ?? '#94A3B8';

    const updated: UniverseNode = {
      ...node,
      degree,
      weightedDegree,
      clusterId,
      clusterLabel,
    };

    let cluster = clusterAccum.get(clusterId);
    if (!cluster) {
      cluster = {
        id: clusterId,
        label: clusterLabel,
        categoryId: node.categoryId || 'other',
        color,
        nodes: [],
        totalVisits: 0,
      };
      clusterAccum.set(clusterId, cluster);
    }
    cluster.nodes.push(updated);
    if (node.type === 'domain' || (node.type === 'memory' && node.visitCount > 0)) {
      cluster.totalVisits += node.visitCount;
    }

    return updated;
  });

  // Fallback visit summation if domains were filtered out
  for (const cluster of clusterAccum.values()) {
    if (cluster.totalVisits === 0) {
      const catNode = cluster.nodes.find((n) => n.type === 'category');
      if (catNode) {
        cluster.totalVisits = catNode.visitCount;
      } else {
        cluster.totalVisits = cluster.nodes.reduce((sum, n) => sum + n.visitCount, 0);
      }
    }
  }

  const clusters: UniverseClusterSummary[] = Array.from(clusterAccum.values())
    .map((c) => ({
      id: c.id,
      label: c.label,
      categoryId: c.categoryId,
      color: c.color,
      nodeCount: c.nodes.length,
      totalVisits: c.totalVisits,
      topNodeIds: [...c.nodes]
        .sort((a, b) => b.degree - a.degree || b.relevanceScore - a.relevanceScore)
        .slice(0, 4)
        .map((n) => n.id),
    }))
    .sort((a, b) => b.nodeCount - a.nodeCount || b.totalVisits - a.totalVisits);

  return { nodes: enrichedNodes, clusters };
}

export function computeUniverseMetrics(
  nodes: UniverseNode[],
  edges: UniverseEdge[],
  clusters: UniverseClusterSummary[],
  now = Date.now()
): UniverseGraphMetrics {
  const topics = nodes.filter((n) => n.type === 'topic');
  const subtopics = nodes.filter((n) => n.type === 'subtopic');
  const domains = nodes.filter((n) => n.type === 'domain');
  const pages = nodes.filter((n) => n.type === 'page');
  const memories = nodes.filter((n) => n.type === 'memory');
  const categories = nodes.filter((n) => n.type === 'category');

  const allTopicNodes = [...topics, ...subtopics].sort(
    (a, b) => b.degree - a.degree || b.visitCount - a.visitCount
  );
  const topTopic = allTopicNodes[0];

  const sortedCategories = [...categories].sort((a, b) => b.visitCount - a.visitCount);
  const topCategory = sortedCategories[0];
  const fallbackCluster = clusters[0];

  const recentCutoff = now - 7 * DAY_MS;
  const recentNodeIds = new Set(
    nodes.filter((n) => n.firstSeenAt >= recentCutoff).map((n) => n.id)
  );
  let newlyDiscoveredConnections = 0;
  for (const edge of edges) {
    if (recentNodeIds.has(edge.source) || recentNodeIds.has(edge.target)) {
      newlyDiscoveredConnections += 1;
    }
  }

  return {
    totalNodes: nodes.length,
    totalEdges: edges.length,
    totalTopics: topics.length,
    totalSubtopics: subtopics.length,
    connectedDomains: domains.length,
    representedPages: pages.length,
    savedMemoriesCount: memories.length,
    mostConnectedTopic: topTopic
      ? { id: topTopic.id, label: topTopic.label, degree: topTopic.degree }
      : null,
    largestCluster: clusters[0]
      ? { id: clusters[0].id, label: clusters[0].label, nodeCount: clusters[0].nodeCount }
      : null,
    mostActiveCategory: topCategory
      ? {
          id: topCategory.id,
          label: topCategory.label,
          visits: topCategory.visitCount,
          color: topCategory.categoryColor,
        }
      : fallbackCluster
      ? {
          id: fallbackCluster.categoryId,
          label: fallbackCluster.label,
          visits: fallbackCluster.totalVisits,
          color: fallbackCluster.color,
        }
      : null,
    newlyDiscoveredConnections,
  };
}
