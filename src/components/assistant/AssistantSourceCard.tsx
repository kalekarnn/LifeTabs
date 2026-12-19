import { Bookmark, ExternalLink, FileText } from 'lucide-react';
import type { AssistantSourceReference, SaveMemoryInput } from '../../types/lifetabs';
import { isSafeHttpUrl } from '../../services/assistant/source-linking.service';
import { SiteFavicon } from '../memory/SiteFavicon';
import { formatRelativeTime } from '../shared/Formatters';

interface AssistantSourceCardProps {
  source: AssistantSourceReference;
  onOpenMemoryDetail: (normalizedUrl: string) => void;
  onSaveMemory: (input: SaveMemoryInput) => void;
}

export function AssistantSourceCard({
  source,
  onOpenMemoryDetail,
  onSaveMemory,
}: AssistantSourceCardProps) {
  const safeHref = isSafeHttpUrl(source.url)
    ? source.url
    : isSafeHttpUrl(source.normalizedUrl)
    ? source.normalizedUrl
    : null;

  return (
    <div className="rounded-lg border border-white/[0.07] bg-[#11131B] p-3 flex flex-col justify-between gap-2.5 hover:border-white/[0.14] transition-colors">
      <div className="flex items-start gap-2.5 min-w-0">
        <SiteFavicon domain={source.domain} faviconUrl={source.faviconUrl} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-zinc-100 leading-snug line-clamp-2">
            {source.title}
          </p>
          <p className="text-[11px] text-zinc-400 mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <span className="font-mono text-zinc-300 truncate max-w-[160px]">{source.domain}</span>
            <span aria-hidden="true">·</span>
            <span style={{ color: source.categoryColor }}>{source.categoryName}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {source.visitCount} visit{source.visitCount === 1 ? '' : 's'}
            </span>
            <span aria-hidden="true">·</span>
            <span>{formatRelativeTime(source.lastVisitedAt)}</span>
          </p>
          {source.topicNames.length > 0 && (
            <p className="text-[11px] text-zinc-500 mt-1 truncate">
              Topics: {source.topicNames.slice(0, 3).join(', ')}
            </p>
          )}
          {source.noteSnippet && (
            <p className="text-[11px] text-zinc-400 mt-1.5 line-clamp-2 border-t border-white/[0.05] pt-1.5">
              Note: {source.noteSnippet}
            </p>
          )}
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/[0.05]">
        <span className="text-[10px] font-mono text-zinc-500 uppercase tracking-wide">
          {source.isSaved ? (source.isPinned ? 'Saved · Pinned' : 'Saved Memory') : 'History Page'}
        </span>
        <div className="flex items-center gap-2 shrink-0">
          {source.isSaved ? (
            <button
              type="button"
              onClick={() => onOpenMemoryDetail(source.normalizedUrl)}
              className="text-[11px] font-medium text-indigo-300 hover:text-indigo-200 inline-flex items-center gap-1 transition-colors"
            >
              <FileText className="w-3 h-3" />
              <span>View Memory</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() =>
                onSaveMemory({
                  normalizedUrl: source.normalizedUrl,
                  url: safeHref ?? source.normalizedUrl,
                  title: source.title,
                  domain: source.domain,
                  faviconUrl: source.faviconUrl,
                  categoryId: source.categoryId,
                  topicIds: source.topicIds,
                  firstVisitedAt: source.firstVisitedAt,
                  lastVisitedAt: source.lastVisitedAt,
                  visitCount: source.visitCount,
                })
              }
              className="text-[11px] font-medium text-zinc-300 hover:text-white inline-flex items-center gap-1 transition-colors"
            >
              <Bookmark className="w-3 h-3 text-indigo-400" />
              <span>Save</span>
            </button>
          )}

          {safeHref && (
            <a
              href={safeHref}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[11px] font-medium text-zinc-400 hover:text-zinc-100 inline-flex items-center gap-1 transition-colors"
            >
              <span>Open</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
