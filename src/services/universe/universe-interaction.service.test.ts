import { describe, expect, it } from 'vitest';
import { INITIAL_CATEGORIES } from '../../db/schema';
import { PreviewBrowserDataProvider } from '../browser/PreviewBrowserDataProvider';
import { DEFAULT_UNIVERSE_FILTER } from './universe-filter.service';
import {
  computeCenterTransform,
  computeFitBoundsTransform,
  extractFocusNeighborhood,
  getAdjacentIds,
  searchUniverseNodes,
} from './universe-interaction.service';

describe('universe-interaction.service & PreviewBrowserDataProvider', () => {
  it('generates deterministic universe graph and node detail in PreviewBrowserDataProvider', async () => {
    const provider = new PreviewBrowserDataProvider();
    const graph = await provider.getUniverseGraph(DEFAULT_UNIVERSE_FILTER);

    expect(graph.nodes.length).toBeGreaterThan(10);
    expect(graph.edges.length).toBeGreaterThan(10);
    expect(graph.metrics.savedMemoriesCount).toBeGreaterThan(0);

    const mcpMemory = graph.nodes.find(
      (n) => n.type === 'memory' && n.normalizedUrl === 'https://github.com/modelcontextprotocol/servers'
    );
    expect(mcpMemory).toBeDefined();

    const detail = await provider.getUniverseNodeDetail(mcpMemory!.id, DEFAULT_UNIVERSE_FILTER);
    expect(detail).not.toBeNull();
    expect(detail?.node.isPinned).toBe(true);
    expect(detail?.connections.length).toBeGreaterThan(0);
  });

  it('searches across titles, domains, and memory tags accurately', async () => {
    const provider = new PreviewBrowserDataProvider();
    const graph = await provider.getUniverseGraph(DEFAULT_UNIVERSE_FILTER);

    const mcpHits = searchUniverseNodes(graph.nodes, 'MCP');
    expect(mcpHits.length).toBeGreaterThan(0);
    expect(mcpHits[0].node.label.toLowerCase()).toContain('mcp');

    const tagHits = searchUniverseNodes(graph.nodes, 'AI Research');
    expect(tagHits.some((h) => h.node.type === 'memory')).toBe(true);
  });

  it('computes adjacent highlight IDs and extracts Focus Mode neighborhood cleanly', async () => {
    const provider = new PreviewBrowserDataProvider();
    const graph = await provider.getUniverseGraph(DEFAULT_UNIVERSE_FILTER);

    const domainNode = graph.nodes.find((n) => n.type === 'domain' && n.domain === 'github.com');
    expect(domainNode).toBeDefined();

    const adj = getAdjacentIds(domainNode!.id, graph.edges);
    expect(adj.nodeIds.has(domainNode!.id)).toBe(true);
    expect(adj.edgeIds.size).toBeGreaterThan(0);

    const focused = extractFocusNeighborhood(graph, domainNode!.id, INITIAL_CATEGORIES);
    expect(focused.nodes.length).toBeLessThanOrEqual(graph.nodes.length);
    expect(focused.nodes.some((n) => n.id === domainNode!.id)).toBe(true);
    expect(focused.edges.length).toBeGreaterThan(0);
  });

  it('calculates center and fit-bounds camera transforms reliably', () => {
    const center = computeCenterTransform(1000, 600, 200, 150, 1.5);
    expect(center.k).toBe(1.5);
    expect(center.x).toBe(1000 / 2 - 200 * 1.5);
    expect(center.y).toBe(600 / 2 - 150 * 1.5);

    const fit = computeFitBoundsTransform(
      1000,
      600,
      [
        { x: 100, y: 100, radius: 20 },
        { x: 700, y: 400, radius: 20 },
      ],
      50
    );
    expect(fit.k).toBeGreaterThan(0.3);
    expect(fit.k).toBeLessThanOrEqual(1.35);
  });
});
