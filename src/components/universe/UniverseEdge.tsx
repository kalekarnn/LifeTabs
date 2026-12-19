import { memo } from 'react';
import type { UniverseEdge as UniverseEdgeModel } from '../../services/universe/universe.types';

interface UniverseEdgeProps {
  edge: UniverseEdgeModel;
  highlighted: boolean;
  dimmed: boolean;
  accentColor?: string;
}

export const UniverseEdge = memo(function UniverseEdge({
  edge,
  highlighted,
  dimmed,
  accentColor,
}: UniverseEdgeProps) {
  const isMemoryLink = edge.type === 'page_saved_as_memory';
  const isHierarchy = edge.type === 'topic_relates_to_topic';

  const baseOpacity = isMemoryLink
    ? 0.65
    : Math.max(0.16, Math.min(0.62, 0.18 + edge.weight * 0.42));

  const opacity = highlighted ? 0.92 : dimmed ? 0.06 : baseOpacity;
  const strokeWidth = highlighted
    ? Math.max(1.8, 1.2 + edge.weight * 1.6)
    : isMemoryLink
    ? 1.6
    : 0.75 + edge.weight * 1.15;

  const stroke = highlighted
    ? accentColor || (isMemoryLink ? '#F59E0B' : '#818CF8')
    : isMemoryLink
    ? '#F59E0B'
    : isHierarchy
    ? 'rgba(148, 163, 184, 0.55)'
    : 'rgba(148, 163, 184, 0.35)';

  return (
    <line
      className="universe-edge pointer-events-none transition-opacity duration-150"
      data-edge-id={edge.id}
      stroke={stroke}
      strokeWidth={strokeWidth}
      strokeOpacity={opacity}
      strokeDasharray={isHierarchy && edge.rawCount <= 1 ? '3 3' : undefined}
    />
  );
});
