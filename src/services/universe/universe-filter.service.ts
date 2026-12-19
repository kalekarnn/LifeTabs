import type {
  UniverseEdge,
  UniverseGraphFilter,
  UniverseNode,
  UniverseNodeType,
} from './universe.types';

export const ALL_UNIVERSE_NODE_TYPES: UniverseNodeType[] = [
  'category',
  'topic',
  'subtopic',
  'domain',
  'page',
  'memory',
];

export const DEFAULT_UNIVERSE_FILTER: UniverseGraphFilter = {
  dateRange: { preset: '30d' },
  includedNodeTypes: [...ALL_UNIVERSE_NODE_TYPES],
  categoryIds: [],
  activityFilter: 'all',
  thresholds: {
    minVisits: 1,
    minTopicFrequency: 1,
    minRelationshipStrength: 0,
    minRelevance: 0,
    maxNodes: 180,
  },
};

export function normalizeUniverseFilter(
  partial?: Partial<UniverseGraphFilter>
): UniverseGraphFilter {
  const includedNodeTypes =
    partial?.includedNodeTypes && partial.includedNodeTypes.length > 0
      ? Array.from(new Set(partial.includedNodeTypes))
      : partial?.includedNodeTypes
      ? []
      : [...ALL_UNIVERSE_NODE_TYPES];

  return {
    dateRange: partial?.dateRange ?? DEFAULT_UNIVERSE_FILTER.dateRange,
    includedNodeTypes,
    categoryIds: partial?.categoryIds ? Array.from(new Set(partial.categoryIds)) : [],
    activityFilter: partial?.activityFilter ?? DEFAULT_UNIVERSE_FILTER.activityFilter,
    thresholds: {
      minVisits: Math.max(1, partial?.thresholds?.minVisits ?? 1),
      minTopicFrequency: Math.max(1, partial?.thresholds?.minTopicFrequency ?? 1),
      minRelationshipStrength: Math.max(
        0,
        Math.min(1, partial?.thresholds?.minRelationshipStrength ?? 0)
      ),
      minRelevance: Math.max(0, Math.min(100, partial?.thresholds?.minRelevance ?? 0)),
      maxNodes: Math.max(20, Math.min(1000, partial?.thresholds?.maxNodes ?? 180)),
    },
  };
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function passesActivityFilter(
  node: UniverseNode,
  filter: UniverseGraphFilter,
  now: number,
  memoryConnectedIds: Set<string>
): boolean {
  switch (filter.activityFilter) {
    case 'all':
      return true;
    case 'most_visited':
      if (node.type === 'category') return node.visitCount >= 1;
      return node.visitCount >= Math.max(2, filter.thresholds.minVisits);
    case 'recently_visited':
      return node.lastSeenAt >= now - 7 * DAY_MS;
    case 'frequently_revisited':
      return node.visitCount >= 3 || node.revisitCount >= 2;
    case 'saved_and_pinned':
      return (
        node.isSaved ||
        node.isPinned ||
        node.type === 'memory' ||
        memoryConnectedIds.has(node.id)
      );
    default:
      return true;
  }
}

function getNodeSelectionPriority(node: UniverseNode): number {
  let typeBoost = 0;
  switch (node.type) {
    case 'category':
      typeBoost = 500;
      break;
    case 'memory':
      typeBoost = node.isPinned ? 460 : 410;
      break;
    case 'topic':
      typeBoost = node.isImportant ? 380 : 320;
      break;
    case 'subtopic':
      typeBoost = node.isImportant ? 300 : 250;
      break;
    case 'domain':
      typeBoost = 220;
      break;
    case 'page':
      typeBoost = node.isSaved ? 240 : 120;
      break;
  }
  return typeBoost + node.relevanceScore + Math.min(60, Math.log1p(node.visitCount) * 14);
}

export function applyGraphFiltersAndCap(
  candidateNodes: UniverseNode[],
  candidateEdges: UniverseEdge[],
  filter: UniverseGraphFilter,
  now = Date.now()
): {
  nodes: UniverseNode[];
  edges: UniverseEdge[];
  truncated: boolean;
  totalCandidateNodes: number;
} {
  const includedTypes = new Set(filter.includedNodeTypes);
  const categorySet = new Set(filter.categoryIds);

  // Identify nodes connected to saved memories so 'saved_and_pinned' preserves contextual graph links
  const memoryConnectedIds = new Set<string>();
  if (filter.activityFilter === 'saved_and_pinned') {
    const savedNodeIds = new Set(
      candidateNodes
        .filter((n) => n.type === 'memory' || n.isSaved || n.isPinned)
        .map((n) => n.id)
    );
    for (const edge of candidateEdges) {
      if (savedNodeIds.has(edge.source)) memoryConnectedIds.add(edge.target);
      if (savedNodeIds.has(edge.target)) memoryConnectedIds.add(edge.source);
    }
  }

  const eligibleNodes = candidateNodes.filter((node) => {
    if (!includedTypes.has(node.type)) return false;
    if (categorySet.size > 0 && !categorySet.has(node.categoryId)) return false;
    if (node.relevanceScore < filter.thresholds.minRelevance) return false;

    if (node.type === 'topic' || node.type === 'subtopic') {
      if (node.visitCount < filter.thresholds.minTopicFrequency) return false;
    } else if (node.type !== 'memory') {
      if (node.visitCount < filter.thresholds.minVisits) return false;
    } else {
      // Saved memories remain visible unless explicitly below minVisits > 1 and not pinned
      if (!node.isPinned && node.visitCount < filter.thresholds.minVisits) return false;
    }

    if (!passesActivityFilter(node, filter, now, memoryConnectedIds)) {
      return false;
    }
    return true;
  });

  const totalCandidateNodes = eligibleNodes.length;
  const maxNodes = filter.thresholds.maxNodes;
  const truncated = eligibleNodes.length > maxNodes;

  const selectedNodes = truncated
    ? [...eligibleNodes]
        .sort(
          (a, b) =>
            getNodeSelectionPriority(b) - getNodeSelectionPriority(a) ||
            b.visitCount - a.visitCount ||
            a.id.localeCompare(b.id)
        )
        .slice(0, maxNodes)
    : eligibleNodes;

  const survivingNodeIds = new Set(selectedNodes.map((n) => n.id));
  const minStrength = filter.thresholds.minRelationshipStrength;

  const survivingEdges = candidateEdges.filter((edge) => {
    if (!survivingNodeIds.has(edge.source) || !survivingNodeIds.has(edge.target)) {
      return false;
    }
    if (edge.source === edge.target) return false;
    if (edge.weight < minStrength) return false;
    return true;
  });

  return {
    nodes: selectedNodes,
    edges: survivingEdges,
    truncated,
    totalCandidateNodes,
  };
}
