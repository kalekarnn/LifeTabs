import * as d3 from 'd3';
import type { UniverseClusterSummary, UniverseEdge, UniverseNode } from './universe.types';

export interface UniverseSimNode extends d3.SimulationNodeDatum {
  id: string;
  node: UniverseNode;
  anchorX: number;
  anchorY: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export interface UniverseSimLink extends d3.SimulationLinkDatum<UniverseSimNode> {
  id: string;
  edge: UniverseEdge;
  source: string | UniverseSimNode;
  target: string | UniverseSimNode;
}

export interface UniverseSimulationHandle {
  simulation: d3.Simulation<UniverseSimNode, UniverseSimLink>;
  simNodes: UniverseSimNode[];
  simLinks: UniverseSimLink[];
  nodeById: Map<string, UniverseSimNode>;
  stop: () => void;
  reheat: (alpha?: number) => void;
}

export function computeClusterAnchors(
  clusters: UniverseClusterSummary[],
  width: number,
  height: number
): Map<string, { x: number; y: number }> {
  const cx = width / 2;
  const cy = height / 2;
  const rx = Math.max(140, Math.min(width * 0.34, 420));
  const ry = Math.max(110, Math.min(height * 0.32, 310));
  const map = new Map<string, { x: number; y: number }>();

  const total = Math.max(1, clusters.length);
  clusters.forEach((cluster, index) => {
    if (total === 1) {
      map.set(cluster.id, { x: cx, y: cy });
      return;
    }
    const angle = (index / total) * Math.PI * 2 - Math.PI / 2;
    map.set(cluster.id, {
      x: cx + Math.cos(angle) * rx,
      y: cy + Math.sin(angle) * ry,
    });
  });

  return map;
}

function getLinkDistance(edge: UniverseEdge, nodeCount: number): number {
  const scale = nodeCount > 350 ? 0.78 : nodeCount > 180 ? 0.9 : 1;
  switch (edge.type) {
    case 'page_saved_as_memory':
      return 34 * scale;
    case 'category_contains_topic':
      return 74 * scale;
    case 'domain_belongs_to_category':
      return 92 * scale;
    case 'topic_relates_to_topic':
      return (edge.rawCount >= 2 ? 56 : 78) * scale;
    case 'page_belongs_to_domain':
      return 52 * scale;
    case 'topic_belongs_to_page':
      return 68 * scale;
    default:
      return 72 * scale;
  }
}

export function createUniverseSimulation(params: {
  nodes: UniverseNode[];
  edges: UniverseEdge[];
  clusters: UniverseClusterSummary[];
  width: number;
  height: number;
  previousPositions?: Map<string, { x: number; y: number }>;
  reducedMotion?: boolean;
}): UniverseSimulationHandle {
  const { nodes, edges, clusters, width, height, previousPositions, reducedMotion } = params;
  const cx = width / 2;
  const cy = height / 2;
  const anchors = computeClusterAnchors(clusters, width, height);
  const count = nodes.length;

  const simNodes: UniverseSimNode[] = nodes.map((node, idx) => {
    const anchor = anchors.get(node.clusterId) ?? { x: cx, y: cy };
    const prev = previousPositions?.get(node.id);
    // Deterministic seeded spiral offset around cluster anchor so initial ticks converge fast without jitter
    const angle = (idx * 2.39996) % (Math.PI * 2);
    const spread = node.type === 'category' ? 12 : 28 + (idx % 7) * 9;
    return {
      id: node.id,
      node,
      anchorX: anchor.x,
      anchorY: anchor.y,
      x: prev?.x ?? anchor.x + Math.cos(angle) * spread,
      y: prev?.y ?? anchor.y + Math.sin(angle) * spread,
      vx: 0,
      vy: 0,
    };
  });

  const nodeById = new Map(simNodes.map((n) => [n.id, n]));
  const simLinks: UniverseSimLink[] = edges
    .filter((e) => nodeById.has(e.source) && nodeById.has(e.target))
    .map((edge) => ({
      id: edge.id,
      edge,
      source: edge.source,
      target: edge.target,
    }));

  const manyBodyStrength = (d: UniverseSimNode): number => {
    const densityScale = count > 600 ? 0.45 : count > 300 ? 0.65 : count > 150 ? 0.85 : 1;
    switch (d.node.type) {
      case 'category':
        return -240 * densityScale;
      case 'topic':
        return -135 * densityScale;
      case 'domain':
        return -110 * densityScale;
      case 'memory':
        return -95 * densityScale;
      case 'subtopic':
        return -80 * densityScale;
      case 'page':
        return -52 * densityScale;
      default:
        return -80 * densityScale;
    }
  };

  const collidePadding = count > 400 ? 4 : 7;

  const simulation = d3
    .forceSimulation<UniverseSimNode, UniverseSimLink>(simNodes)
    .alphaDecay(count > 400 ? 0.045 : 0.032)
    .velocityDecay(0.38)
    .force(
      'link',
      d3
        .forceLink<UniverseSimNode, UniverseSimLink>(simLinks)
        .id((d) => d.id)
        .distance((l) => getLinkDistance(l.edge, count))
        .strength((l) => Math.max(0.18, Math.min(0.85, 0.25 + l.edge.weight * 0.55)))
    )
    .force(
      'charge',
      d3.forceManyBody<UniverseSimNode>().strength(manyBodyStrength).theta(0.88).distanceMax(460)
    )
    .force(
      'collide',
      d3
        .forceCollide<UniverseSimNode>((d) => d.node.radius + collidePadding)
        .strength(0.85)
        .iterations(count > 450 ? 1 : 2)
    )
    .force(
      'clusterX',
      d3.forceX<UniverseSimNode>((d) => d.anchorX).strength((d) =>
        d.node.type === 'category' ? 0.14 : 0.045
      )
    )
    .force(
      'clusterY',
      d3.forceY<UniverseSimNode>((d) => d.anchorY).strength((d) =>
        d.node.type === 'category' ? 0.14 : 0.045
      )
    )
    .force('center', d3.forceCenter(cx, cy).strength(0.04));

  // Pre-warm initial layout slightly so first painted frame is already legible
  const warmupTicks = reducedMotion ? (count > 400 ? 90 : 140) : count > 400 ? 35 : 55;
  simulation.stop();
  for (let i = 0; i < warmupTicks; i += 1) {
    simulation.tick();
  }

  if (!reducedMotion) {
    simulation.alpha(0.38).restart();
  }

  return {
    simulation,
    simNodes,
    simLinks,
    nodeById,
    stop: () => {
      simulation.stop();
    },
    reheat: (alpha = 0.25) => {
      simulation.alpha(alpha).restart();
    },
  };
}

export function stepSimulationStatic(
  handle: UniverseSimulationHandle,
  ticks = 120
): void {
  handle.simulation.stop();
  for (let i = 0; i < ticks; i += 1) {
    handle.simulation.tick();
  }
}
