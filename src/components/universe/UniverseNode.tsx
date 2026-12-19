import { memo } from 'react';
import type { UniverseNode as UniverseNodeModel } from '../../services/universe/universe.types';

interface UniverseNodeProps {
  node: UniverseNodeModel;
  isSelected: boolean;
  isFocused: boolean;
  isHighlighted: boolean;
  isDimmed: boolean;
  showLabel: boolean;
  onSelect: (nodeId: string) => void;
  onHover: (nodeId: string | null) => void;
}

function truncateLabel(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, maxLen - 1)}…`;
}

export const UniverseNode = memo(function UniverseNode({
  node,
  isSelected,
  isFocused,
  isHighlighted,
  isDimmed,
  showLabel,
  onSelect,
  onHover,
}: UniverseNodeProps) {
  const r = node.radius;
  const opacity = isDimmed ? 0.18 : 1;
  const color = node.categoryColor || '#818CF8';
  const maxChars =
    node.type === 'category'
      ? 24
      : node.type === 'topic' || node.type === 'domain'
      ? 22
      : 28;

  const renderShape = () => {
    if (node.type === 'memory') {
      const memStroke = node.isPinned ? '#F59E0B' : '#A5B4FC';
      const diamondSize = r * 1.15;
      return (
        <>
          <polygon
            points={`0,${-diamondSize - 3} ${diamondSize + 3},0 0,${diamondSize + 3} ${-diamondSize - 3},0`}
            fill={node.isPinned ? 'rgba(245, 158, 11, 0.16)' : 'rgba(129, 140, 248, 0.16)'}
            stroke={memStroke}
            strokeWidth={isSelected || isFocused ? 2.2 : 1.5}
          />
          <circle
            r={Math.max(4.5, r * 0.58)}
            fill={node.isPinned ? '#F59E0B' : '#818CF8'}
            stroke="#090A0F"
            strokeWidth={1.5}
          />
        </>
      );
    }

    if (node.type === 'domain') {
      const size = r * 1.65;
      return (
        <>
          <rect
            x={-size / 2}
            y={-size / 2}
            width={size}
            height={size}
            rx={4.5}
            fill={`${color}29`}
            stroke={isSelected || isFocused ? '#F8FAFC' : color}
            strokeWidth={isSelected || isFocused ? 2.2 : 1.4}
          />
          {node.isSaved && (
            <circle cx={size / 2 - 2} cy={-size / 2 + 2} r={3} fill="#F59E0B" />
          )}
        </>
      );
    }

    if (node.type === 'category') {
      return (
        <>
          <circle
            r={r + 4}
            fill={`${color}12`}
            stroke={`${color}40`}
            strokeWidth={1}
          />
          <circle
            r={r}
            fill={`${color}2E`}
            stroke={isSelected || isFocused ? '#F8FAFC' : color}
            strokeWidth={isSelected || isFocused ? 2.5 : 1.8}
          />
          <circle r={3.2} fill={color} />
        </>
      );
    }

    if (node.type === 'subtopic') {
      return (
        <circle
          r={r}
          fill={`${color}1E`}
          stroke={isSelected || isFocused ? '#F8FAFC' : color}
          strokeWidth={isSelected || isFocused ? 2 : 1.2}
          strokeDasharray="3 2"
        />
      );
    }

    if (node.type === 'page') {
      return (
        <>
          <circle
            r={r}
            fill={node.isSaved ? 'rgba(245, 158, 11, 0.35)' : `${color}45`}
            stroke={
              isSelected || isFocused
                ? '#F8FAFC'
                : node.isSaved
                ? '#F59E0B'
                : `${color}CC`
            }
            strokeWidth={isSelected || isFocused ? 2 : 1.1}
          />
        </>
      );
    }

    // Default: topic
    return (
      <>
        <circle
          r={r}
          fill={`${color}30`}
          stroke={
            isSelected || isFocused
              ? '#F8FAFC'
              : node.isImportant
              ? '#FBBF24'
              : color
          }
          strokeWidth={isSelected || isFocused ? 2.2 : node.isImportant ? 1.8 : 1.5}
        />
      </>
    );
  };

  return (
    <g
      className="universe-node cursor-pointer focus:outline-none"
      data-node-id={node.id}
      role="button"
      tabIndex={0}
      aria-label={`${node.type}: ${node.label}, ${node.visitCount} visits, ${node.degree} connections`}
      style={{ opacity }}
      onMouseEnter={() => onHover(node.id)}
      onMouseLeave={() => onHover(null)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(node.id);
        }
      }}
    >
      {(isSelected || isFocused || isHighlighted) && (
        <circle
          r={r + 8}
          fill="none"
          stroke={isSelected ? '#818CF8' : isFocused ? '#38BDF8' : `${color}80`}
          strokeWidth={isSelected ? 1.8 : 1.2}
          strokeOpacity={0.85}
        />
      )}

      {renderShape()}

      {showLabel && (
        <g transform={`translate(0, ${r + 13})`} className="pointer-events-none select-none">
          <text
            textAnchor="middle"
            className={
              node.type === 'category'
                ? 'fill-zinc-100 text-[11px] font-semibold'
                : node.type === 'topic' || node.type === 'memory'
                ? 'fill-zinc-200 text-[10px] font-medium'
                : 'fill-zinc-300 text-[9.5px] font-normal'
            }
            style={{
              paintOrder: 'stroke',
              stroke: '#090A0F',
              strokeWidth: 3.5,
              strokeLinejoin: 'round',
            }}
          >
            {truncateLabel(node.label, maxChars)}
          </text>
        </g>
      )}
    </g>
  );
});
