import * as d3 from 'd3';
import { LocateFixed, Maximize2, Minus, Plus, RotateCcw, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  computeCenterTransform,
  computeFitBoundsTransform,
  getAdjacentIds,
} from '../../services/universe/universe-interaction.service';
import {
  createUniverseSimulation,
  type UniverseSimulationHandle,
} from '../../services/universe/universe-layout.service';
import type {
  UniverseGraphData,
  UniverseNode as UniverseNodeModel,
} from '../../services/universe/universe.types';
import { UniverseEdge } from './UniverseEdge';
import { UniverseLegend } from './UniverseLegend';
import { UniverseNode } from './UniverseNode';

interface UniverseCanvasProps {
  graph: UniverseGraphData;
  selectedNodeId: string | null;
  hoveredNodeId: string | null;
  focusNodeId: string | null;
  focusNodeLabel?: string;
  reducedMotion: boolean;
  centerTarget: { nodeId: string; nonce: number } | null;
  onSelectNode: (nodeId: string | null) => void;
  onHoverNode: (nodeId: string | null) => void;
  onExitFocus: () => void;
}

export function UniverseCanvas({
  graph,
  selectedNodeId,
  hoveredNodeId,
  focusNodeId,
  focusNodeLabel,
  reducedMotion,
  centerTarget,
  onSelectNode,
  onHoverNode,
  onExitFocus,
}: UniverseCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const zoomGroupRef = useRef<SVGGElement | null>(null);
  const zoomBehaviorRef = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const simHandleRef = useRef<UniverseSimulationHandle | null>(null);
  const positionMapRef = useRef<Map<string, { x: number; y: number }>>(new Map());
  const onSelectRef = useRef(onSelectNode);
  onSelectRef.current = onSelectNode;

  const [dimensions, setDimensions] = useState({ width: 920, height: 600 });
  const [zoomK, setZoomK] = useState(1);

  // Track responsive container bounds
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 120 && rect.height > 120) {
        setDimensions({
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        });
      }
    };
    updateSize();

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Configure D3 zoom + pan
  useEffect(() => {
    const svgEl = svgRef.current;
    const gEl = zoomGroupRef.current;
    if (!svgEl || !gEl) return;

    const svgSelection = d3.select(svgEl);
    const gSelection = d3.select(gEl);

    const zoom = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.28, 3.6])
      .filter((event) => {
        // Allow wheel zoom anywhere and pan on non-node targets (drag handles node dragging)
        if (event.type === 'wheel') return true;
        if (event.type === 'dblclick') return false;
        const target = event.target as Element | null;
        return !target?.closest('.universe-node');
      })
      .on('zoom', (event) => {
        gSelection.attr('transform', event.transform.toString());
        const nextK = Number(event.transform.k.toFixed(2));
        setZoomK((prev) => (Math.abs(prev - nextK) >= 0.04 ? nextK : prev));
      });

    svgSelection.call(zoom);
    zoomBehaviorRef.current = zoom;

    return () => {
      svgSelection.on('.zoom', null);
      zoomBehaviorRef.current = null;
    };
  }, []);

  const applyTransform = useCallback(
    (x: number, y: number, k: number, animate = true) => {
      const svgEl = svgRef.current;
      const zoom = zoomBehaviorRef.current;
      if (!svgEl || !zoom) return;
      const target = d3.zoomIdentity.translate(x, y).scale(k);
      const sel = d3.select(svgEl);
      if (animate && !reducedMotion) {
        sel.transition().duration(320).call(zoom.transform, target);
      } else {
        sel.call(zoom.transform, target);
      }
    },
    [reducedMotion]
  );

  const fitAllNodes = useCallback(
    (animate = true) => {
      const pts: Array<{ x: number; y: number; radius: number }> = [];
      for (const n of graph.nodes) {
        const pos = positionMapRef.current.get(n.id);
        if (pos) {
          pts.push({ x: pos.x, y: pos.y, radius: n.radius });
        }
      }
      if (pts.length === 0) return;
      const t = computeFitBoundsTransform(dimensions.width, dimensions.height, pts, 58);
      applyTransform(t.x, t.y, t.k, animate);
    },
    [applyTransform, dimensions.height, dimensions.width, graph.nodes]
  );

  // Create & run D3 force simulation whenever graph nodes/edges change
  useEffect(() => {
    const gEl = zoomGroupRef.current;
    if (!gEl) return;

    const handle = createUniverseSimulation({
      nodes: graph.nodes,
      edges: graph.edges,
      clusters: graph.clusters,
      width: dimensions.width,
      height: dimensions.height,
      previousPositions: positionMapRef.current,
      reducedMotion,
    });
    simHandleRef.current = handle;

    const gSelection = d3.select(gEl);

    const syncDomPositions = () => {
      gSelection
        .selectAll<SVGGElement, unknown>('.universe-node')
        .attr('transform', function () {
          const id = this.getAttribute('data-node-id');
          const simNode = id ? handle.nodeById.get(id) : undefined;
          if (!simNode) return '';
          positionMapRef.current.set(simNode.id, { x: simNode.x, y: simNode.y });
          return `translate(${simNode.x.toFixed(1)}, ${simNode.y.toFixed(1)})`;
        });

      gSelection
        .selectAll<SVGLineElement, unknown>('.universe-edge')
        .attr('x1', function () {
          const id = this.getAttribute('data-edge-id');
          const link = handle.simLinks.find((l) => l.id === id);
          if (!link) return 0;
          const src = typeof link.source === 'string' ? handle.nodeById.get(link.source) : link.source;
          return src?.x ?? 0;
        })
        .attr('y1', function () {
          const id = this.getAttribute('data-edge-id');
          const link = handle.simLinks.find((l) => l.id === id);
          if (!link) return 0;
          const src = typeof link.source === 'string' ? handle.nodeById.get(link.source) : link.source;
          return src?.y ?? 0;
        })
        .attr('x2', function () {
          const id = this.getAttribute('data-edge-id');
          const link = handle.simLinks.find((l) => l.id === id);
          if (!link) return 0;
          const tgt = typeof link.target === 'string' ? handle.nodeById.get(link.target) : link.target;
          return tgt?.x ?? 0;
        })
        .attr('y2', function () {
          const id = this.getAttribute('data-edge-id');
          const link = handle.simLinks.find((l) => l.id === id);
          if (!link) return 0;
          const tgt = typeof link.target === 'string' ? handle.nodeById.get(link.target) : link.target;
          return tgt?.y ?? 0;
        });
    };

    // Fast O(1) lookup map for edges during tick
    const linkById = new Map(handle.simLinks.map((l) => [l.id, l]));
    const syncDomPositionsFast = () => {
      gSelection
        .selectAll<SVGGElement, unknown>('.universe-node')
        .attr('transform', function () {
          const id = this.getAttribute('data-node-id');
          const simNode = id ? handle.nodeById.get(id) : undefined;
          if (!simNode) return '';
          positionMapRef.current.set(simNode.id, { x: simNode.x, y: simNode.y });
          return `translate(${simNode.x.toFixed(1)}, ${simNode.y.toFixed(1)})`;
        });

      gSelection
        .selectAll<SVGLineElement, unknown>('.universe-edge')
        .attr('x1', function () {
          const id = this.getAttribute('data-edge-id');
          const link = id ? linkById.get(id) : undefined;
          const src = link
            ? typeof link.source === 'string'
              ? handle.nodeById.get(link.source)
              : link.source
            : undefined;
          return src ? src.x.toFixed(1) : '0';
        })
        .attr('y1', function () {
          const id = this.getAttribute('data-edge-id');
          const link = id ? linkById.get(id) : undefined;
          const src = link
            ? typeof link.source === 'string'
              ? handle.nodeById.get(link.source)
              : link.source
            : undefined;
          return src ? src.y.toFixed(1) : '0';
        })
        .attr('x2', function () {
          const id = this.getAttribute('data-edge-id');
          const link = id ? linkById.get(id) : undefined;
          const tgt = link
            ? typeof link.target === 'string'
              ? handle.nodeById.get(link.target)
              : link.target
            : undefined;
          return tgt ? tgt.x.toFixed(1) : '0';
        })
        .attr('y2', function () {
          const id = this.getAttribute('data-edge-id');
          const link = id ? linkById.get(id) : undefined;
          const tgt = link
            ? typeof link.target === 'string'
              ? handle.nodeById.get(link.target)
              : link.target
            : undefined;
          return tgt ? tgt.y.toFixed(1) : '0';
        });
    };

    // Initial synchronous position paint
    syncDomPositionsFast();

    // Drag vs click disambiguation on nodes
    let dragMeta = { startX: 0, startY: 0, moved: false };
    const dragBehavior = d3
      .drag<SVGGElement, unknown>()
      .on('start', function (event) {
        event.sourceEvent?.stopPropagation();
        const id = this.getAttribute('data-node-id');
        const simNode = id ? handle.nodeById.get(id) : undefined;
        if (!simNode) return;
        dragMeta = { startX: event.x, startY: event.y, moved: false };
        if (!reducedMotion && !event.active) {
          handle.simulation.alphaTarget(0.22).restart();
        }
        simNode.fx = simNode.x;
        simNode.fy = simNode.y;
      })
      .on('drag', function (event) {
        const id = this.getAttribute('data-node-id');
        const simNode = id ? handle.nodeById.get(id) : undefined;
        if (!simNode) return;
        if (Math.hypot(event.x - dragMeta.startX, event.y - dragMeta.startY) > 4) {
          dragMeta.moved = true;
        }
        simNode.fx = event.x;
        simNode.fy = event.y;
        if (reducedMotion) {
          simNode.x = event.x;
          simNode.y = event.y;
          syncDomPositionsFast();
        }
      })
      .on('end', function (event) {
        const id = this.getAttribute('data-node-id');
        const simNode = id ? handle.nodeById.get(id) : undefined;
        if (!simNode) return;
        if (!reducedMotion && !event.active) {
          handle.simulation.alphaTarget(0);
        }
        simNode.fx = null;
        simNode.fy = null;
        if (!dragMeta.moved) {
          onSelectRef.current(simNode.id);
        }
      });

    gSelection.selectAll<SVGGElement, unknown>('.universe-node').call(dragBehavior);

    if (!reducedMotion) {
      handle.simulation.on('tick', syncDomPositionsFast);
    } else {
      void syncDomPositions;
    }

    return () => {
      handle.simulation.on('tick', null);
      handle.stop();
      gSelection.selectAll('.universe-node').on('.drag', null);
      simHandleRef.current = null;
    };
  }, [dimensions.height, dimensions.width, graph, reducedMotion]);

  // Center camera on search hit or explicit centerTarget
  useEffect(() => {
    if (!centerTarget) return;
    const pos = positionMapRef.current.get(centerTarget.nodeId);
    if (!pos) return;
    const t = computeCenterTransform(
      dimensions.width,
      dimensions.height,
      pos.x,
      pos.y,
      Math.max(1.25, zoomK)
    );
    applyTransform(t.x, t.y, t.k, true);
  }, [applyTransform, centerTarget, dimensions.height, dimensions.width, zoomK]);

  // Hover & selection highlight adjacency
  const activeAnchorId = hoveredNodeId ?? selectedNodeId;
  const adjacency = useMemo(() => {
    if (!activeAnchorId) return null;
    return getAdjacentIds(activeAnchorId, graph.edges);
  }, [activeAnchorId, graph.edges]);

  const hoveredNode = useMemo(
    () => (hoveredNodeId ? graph.nodes.find((n) => n.id === hoveredNodeId) ?? null : null),
    [graph.nodes, hoveredNodeId]
  );

  const nodeColorMap = useMemo(
    () => new Map<string, UniverseNodeModel>(graph.nodes.map((n) => [n.id, n])),
    [graph.nodes]
  );

  const shouldShowLabel = (node: UniverseNodeModel): boolean => {
    if (node.id === selectedNodeId || node.id === hoveredNodeId || node.id === focusNodeId) {
      return true;
    }
    if (adjacency && adjacency.nodeIds.has(node.id)) {
      return true;
    }
    if (node.type === 'category') return true;
    if (node.type === 'memory') return zoomK >= 0.65 || node.isPinned;
    if (node.type === 'topic') {
      return graph.nodes.length <= 160 ? zoomK >= 0.72 : zoomK >= 0.92 || Boolean(node.isImportant);
    }
    if (node.type === 'domain') {
      return zoomK >= 0.92 || node.relevanceScore >= 62;
    }
    if (node.type === 'subtopic') {
      return zoomK >= 1.05 || node.relevanceScore >= 68;
    }
    // page nodes only show labels on deep zoom or selection/hover
    return zoomK >= 1.48;
  };

  const handleZoomStep = (factor: number) => {
    const svgEl = svgRef.current;
    const zoom = zoomBehaviorRef.current;
    if (!svgEl || !zoom) return;
    const sel = d3.select(svgEl);
    if (reducedMotion) {
      sel.call(zoom.scaleBy, factor);
    } else {
      sel.transition().duration(200).call(zoom.scaleBy, factor);
    }
  };

  const handleResetCamera = () => {
    applyTransform(0, 0, 1, true);
  };

  return (
    <div
      ref={containerRef}
      className="relative w-full h-[540px] lg:h-[620px] rounded-xl border border-white/[0.08] bg-[#090A0F] overflow-hidden select-none"
    >
      {/* Subtle obsidian starfield radial backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 45%, rgba(99, 102, 241, 0.08) 0%, rgba(15, 23, 42, 0.03) 45%, rgba(9, 10, 15, 0) 75%)',
        }}
      />

      <svg
        ref={svgRef}
        width={dimensions.width}
        height={dimensions.height}
        viewBox={`0 0 ${dimensions.width} ${dimensions.height}`}
        role="img"
        aria-label={`Interactive knowledge graph with ${graph.nodes.length} nodes and ${graph.edges.length} connections`}
        className="w-full h-full block cursor-grab active:cursor-grabbing"
        onClick={(e) => {
          const target = e.target as Element | null;
          if (!target?.closest('.universe-node')) {
            onSelectNode(null);
          }
        }}
      >
        <g ref={zoomGroupRef}>
          <g className="universe-edges">
            {graph.edges.map((edge) => {
              const highlighted = adjacency ? adjacency.edgeIds.has(edge.id) : false;
              const dimmed = Boolean(adjacency && !highlighted);
              const accentColor =
                nodeColorMap.get(edge.source)?.categoryColor ??
                nodeColorMap.get(edge.target)?.categoryColor;
              return (
                <UniverseEdge
                  key={edge.id}
                  edge={edge}
                  highlighted={highlighted}
                  dimmed={dimmed}
                  accentColor={accentColor}
                />
              );
            })}
          </g>

          <g className="universe-nodes">
            {graph.nodes.map((node) => {
              const isSelected = node.id === selectedNodeId;
              const isFocused = node.id === focusNodeId;
              const isHighlighted = Boolean(
                adjacency && adjacency.nodeIds.has(node.id) && !isSelected
              );
              const isDimmed = Boolean(adjacency && !adjacency.nodeIds.has(node.id));
              return (
                <UniverseNode
                  key={node.id}
                  node={node}
                  isSelected={isSelected}
                  isFocused={isFocused}
                  isHighlighted={isHighlighted}
                  isDimmed={isDimmed}
                  showLabel={shouldShowLabel(node)}
                  onSelect={onSelectNode}
                  onHover={onHoverNode}
                />
              );
            })}
          </g>
        </g>
      </svg>

      {/* Focus Mode Banner */}
      {focusNodeId && (
        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-3 px-3.5 py-1.5 rounded-lg border border-sky-400/35 bg-[#0B0C12]/95 backdrop-blur-md shadow-xl text-xs">
          <span className="text-sky-300 font-medium truncate max-w-[220px]">
            Focus: {focusNodeLabel ?? focusNodeId}
          </span>
          <span className="text-zinc-500 font-mono tabular-nums">
            {graph.nodes.length} nodes
          </span>
          <button
            type="button"
            onClick={onExitFocus}
            className="inline-flex items-center gap-1 text-zinc-300 hover:text-white font-medium"
          >
            <X className="w-3.5 h-3.5" />
            <span>Return to Full Universe</span>
          </button>
        </div>
      )}

      {/* Hover Tooltip Overlay */}
      {hoveredNode && (
        <div className="pointer-events-none absolute top-3 left-3 z-20 max-w-xs rounded-lg border border-white/[0.1] bg-[#0B0C12]/95 backdrop-blur-md px-3 py-2 shadow-xl space-y-1">
          <div className="flex items-center gap-2">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: hoveredNode.categoryColor }}
            />
            <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-400">
              {hoveredNode.type}
              {hoveredNode.isPinned ? ' · Pinned' : hoveredNode.isSaved ? ' · Saved' : ''}
            </span>
          </div>
          <div className="text-xs font-semibold text-zinc-100 leading-snug line-clamp-2">
            {hoveredNode.label}
          </div>
          <div className="text-[11px] font-mono tabular-nums text-zinc-400">
            {hoveredNode.visitCount} visits · {hoveredNode.degree} connections · {hoveredNode.categoryName}
          </div>
        </div>
      )}

      {/* Bottom-left Legend */}
      <div className="absolute bottom-3 left-3 z-20">
        <UniverseLegend />
      </div>

      {/* Bottom-right Camera & Zoom Controls */}
      <div className="absolute bottom-3 right-3 z-20 flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#0B0C12]/90 backdrop-blur-md p-1 shadow-lg">
        <button
          type="button"
          onClick={() => handleZoomStep(1.28)}
          title="Zoom in"
          aria-label="Zoom in"
          className="w-7 h-7 rounded flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/[0.08]"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => handleZoomStep(0.78)}
          title="Zoom out"
          aria-label="Zoom out"
          className="w-7 h-7 rounded flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/[0.08]"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => fitAllNodes(true)}
          title="Fit graph to screen"
          aria-label="Fit graph to screen"
          className="w-7 h-7 rounded flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/[0.08]"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={handleResetCamera}
          title="Reset camera"
          aria-label="Reset camera"
          className="w-7 h-7 rounded flex items-center justify-center text-zinc-300 hover:text-white hover:bg-white/[0.08]"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
        {selectedNodeId && (
          <button
            type="button"
            onClick={() => {
              const pos = positionMapRef.current.get(selectedNodeId);
              if (!pos) return;
              const t = computeCenterTransform(
                dimensions.width,
                dimensions.height,
                pos.x,
                pos.y,
                Math.max(1.35, zoomK)
              );
              applyTransform(t.x, t.y, t.k, true);
            }}
            title="Center on selected node"
            aria-label="Center on selected node"
            className="w-7 h-7 rounded flex items-center justify-center text-indigo-300 hover:text-white hover:bg-indigo-500/20"
          >
            <LocateFixed className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
