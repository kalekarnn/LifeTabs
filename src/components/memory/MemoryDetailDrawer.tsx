import {
  ArrowUpRight,
  Bookmark,
  BookmarkCheck,
  FolderOpen,
  Pin,
  Plus,
  Sparkles,
  StickyNote,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type {
  MemoryCollection,
  MemoryDetailData,
  MemoryTagWithCount,
  SaveMemoryInput,
} from '../../types/lifetabs';
import { formatDateTime, formatShortDate } from '../shared/Formatters';
import { isSafeHttpUrl } from '../../utils/url';
import { SiteFavicon } from './SiteFavicon';

interface MemoryDetailDrawerProps {
  detail: MemoryDetailData | null;
  loading: boolean;
  availableTags: MemoryTagWithCount[];
  collections: MemoryCollection[];
  onClose: () => void;
  onSaveMemory: (input: SaveMemoryInput) => Promise<void>;
  onTogglePin: (memoryId: string, isPinned: boolean) => Promise<void>;
  onUnsaveMemory: (memoryId: string) => Promise<void>;
  onDeleteMemoryPermanently: (memoryId: string) => Promise<void>;
  onSaveNote: (memoryId: string, content: string) => Promise<void>;
  onDeleteNote: (memoryId: string) => Promise<void>;
  onAddTag: (memoryId: string, tagName: string) => Promise<void>;
  onRemoveTag: (memoryId: string, tagId: string) => Promise<void>;
  onToggleCollection: (
    memoryId: string,
    collectionId: string,
    assigned: boolean
  ) => Promise<void>;
  onCreateCollection: (name: string, description?: string) => Promise<void>;
  onOpenRelated: (normalizedUrl: string) => Promise<void>;
}

export function MemoryDetailDrawer({
  detail,
  loading,
  availableTags,
  collections,
  onClose,
  onSaveMemory,
  onTogglePin,
  onUnsaveMemory,
  onDeleteMemoryPermanently,
  onSaveNote,
  onDeleteNote,
  onAddTag,
  onRemoveTag,
  onToggleCollection,
  onCreateCollection,
  onOpenRelated,
}: MemoryDetailDrawerProps) {
  const [noteDraft, setNoteDraft] = useState('');
  const [tagDraft, setTagDraft] = useState('');
  const [newCollectionName, setNewCollectionName] = useState('');
  const [confirmPermanentDelete, setConfirmPermanentDelete] = useState(false);

  const item = detail?.item ?? null;
  const activeCollections = detail?.collections?.length ? detail.collections : collections;

  useEffect(() => {
    setNoteDraft(item?.note?.content ?? '');
    setTagDraft('');
    setConfirmPermanentDelete(false);
  }, [item?.normalizedUrl, item?.note?.content]);

  useEffect(() => {
    if (!detail && !loading) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [detail, loading, onClose]);

  const tagSuggestions = useMemo(() => {
    if (!item) return [];
    const assignedIds = new Set(item.tags.map((t) => t.id));
    const q = tagDraft.trim().toLowerCase();
    return availableTags
      .filter((t) => !assignedIds.has(t.id))
      .filter((t) => (q ? t.normalizedName.includes(q) : true))
      .slice(0, 6);
  }, [availableTags, item, tagDraft]);

  if (!detail && !loading) return null;

  const handleSaveNoteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!item) return;
    if (!item.isSaved || !item.memoryId) {
      await onSaveMemory({
        normalizedUrl: item.normalizedUrl,
        url: item.url,
        title: item.title,
        domain: item.domain,
        faviconUrl: item.faviconUrl,
        categoryId: item.categoryId,
        topicIds: item.topicIds,
        firstVisitedAt: item.firstVisitedAt,
        lastVisitedAt: item.lastVisitedAt,
        visitCount: item.visitCount,
        noteContent: noteDraft,
      });
      return;
    }
    await onSaveNote(item.memoryId, noteDraft);
  };

  const handleAddTagSubmit = async (tagNameRaw: string) => {
    const clean = tagNameRaw.trim();
    if (!item || !clean) return;
    if (!item.isSaved || !item.memoryId) {
      await onSaveMemory({
        normalizedUrl: item.normalizedUrl,
        url: item.url,
        title: item.title,
        domain: item.domain,
        faviconUrl: item.faviconUrl,
        categoryId: item.categoryId,
        topicIds: item.topicIds,
        firstVisitedAt: item.firstVisitedAt,
        lastVisitedAt: item.lastVisitedAt,
        visitCount: item.visitCount,
        tags: [clean],
      });
    } else {
      await onAddTag(item.memoryId, clean);
    }
    setTagDraft('');
  };

  const handleQuickSave = async () => {
    if (!item) return;
    await onSaveMemory({
      normalizedUrl: item.normalizedUrl,
      url: item.url,
      title: item.title,
      domain: item.domain,
      faviconUrl: item.faviconUrl,
      categoryId: item.categoryId,
      topicIds: item.topicIds,
      firstVisitedAt: item.firstVisitedAt,
      lastVisitedAt: item.lastVisitedAt,
      visitCount: item.visitCount,
      noteContent: noteDraft.trim() ? noteDraft : undefined,
    });
  };

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-black/65 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Memory details"
    >
      <aside
        className="w-full max-w-xl bg-[#0B0C13] border-l border-white/[0.08] h-full overflow-y-auto p-6 space-y-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {loading && !item ? (
          <div className="space-y-4 animate-pulse">
            <div className="h-7 w-56 rounded bg-white/[0.06]" />
            <div className="h-20 rounded-xl bg-white/[0.04]" />
            <div className="h-44 rounded-xl bg-white/[0.04]" />
          </div>
        ) : item ? (
          <>
            {/* Header */}
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3 min-w-0">
                <SiteFavicon domain={item.domain} faviconUrl={item.faviconUrl} />
                <div className="min-w-0">
                  <h2 className="text-base font-semibold text-zinc-100 leading-snug break-words">
                    {item.title}
                  </h2>
                  <p className="text-xs text-zinc-400 mt-1">
                    <span className="font-mono">{item.domain}</span>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    <span>{item.categoryName}</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close memory detail drawer"
                className="w-8 h-8 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] flex items-center justify-center text-zinc-400 hover:text-zinc-100 transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Original URL + Safe External Open */}
            <div className="rounded-xl border border-white/[0.07] bg-[#10121B] p-4 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] text-zinc-500">Original URL</p>
                  <p className="text-xs font-mono text-zinc-300 break-all mt-0.5">
                    {item.url}
                  </p>
                </div>
                {isSafeHttpUrl(item.url) ? (
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium inline-flex items-center gap-1.5 shrink-0 transition-colors"
                  >
                    <span>Open Original Page</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </a>
                ) : (
                  <span className="h-8 px-3 rounded-lg bg-white/[0.04] border border-white/[0.08] text-zinc-400 text-xs inline-flex items-center shrink-0">
                    Unsafe URL Blocked
                  </span>
                )}
              </div>

              {item.topicNames.length > 0 && (
                <div className="pt-2.5 border-t border-white/[0.06] text-xs">
                  <span className="text-zinc-500">Extracted topics: </span>
                  <span className="text-zinc-200">{item.topicNames.join(' · ')}</span>
                </div>
              )}
            </div>

            {/* Visit & Saved Metadata */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded-xl border border-white/[0.07] bg-[#10121B] p-3">
                <p className="text-[11px] text-zinc-500">Visit Count</p>
                <p className="text-base font-semibold font-mono tabular-nums text-zinc-100 mt-1">
                  {item.visitCount}
                </p>
              </div>
              <div className="rounded-xl border border-white/[0.07] bg-[#10121B] p-3">
                <p className="text-[11px] text-zinc-500">First Visited</p>
                <p className="text-xs font-mono text-zinc-200 mt-1.5">
                  {formatShortDate(item.firstVisitedAt)}
                </p>
              </div>
              <div className="rounded-xl border border-white/[0.07] bg-[#10121B] p-3">
                <p className="text-[11px] text-zinc-500">Last Visited</p>
                <p className="text-xs font-mono text-zinc-200 mt-1.5">
                  {formatDateTime(item.lastVisitedAt)}
                </p>
              </div>
              <div className="rounded-xl border border-white/[0.07] bg-[#10121B] p-3">
                <p className="text-[11px] text-zinc-500">Saved Date</p>
                <p className="text-xs font-mono text-zinc-200 mt-1.5">
                  {item.savedAt ? formatShortDate(item.savedAt) : 'Not saved'}
                </p>
              </div>
            </div>

            {/* Memory Status Controls */}
            <div className="rounded-xl border border-white/[0.07] bg-[#10121B] p-4 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                {!item.isSaved || !item.memoryId ? (
                  <button
                    type="button"
                    onClick={() => void handleQuickSave()}
                    className="h-9 px-3.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Bookmark className="w-3.5 h-3.5" />
                    <span>Save to Memory</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => void onTogglePin(item.memoryId!, !item.isPinned)}
                      className={`h-8 px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                        item.isPinned
                          ? 'bg-amber-500/15 border-amber-500/35 text-amber-200 hover:bg-amber-500/20'
                          : 'bg-white/[0.05] border-white/[0.08] text-zinc-200 hover:bg-white/[0.09]'
                      }`}
                    >
                      <Pin className="w-3.5 h-3.5" />
                      <span>{item.isPinned ? 'Pinned' : 'Pin Memory'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void onUnsaveMemory(item.memoryId!)}
                      className="h-8 px-3 rounded-lg bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.08] text-xs font-medium text-zinc-300 inline-flex items-center gap-1.5 transition-colors"
                    >
                      <BookmarkCheck className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Unsave</span>
                    </button>

                    {!confirmPermanentDelete ? (
                      <button
                        type="button"
                        onClick={() => setConfirmPermanentDelete(true)}
                        className="h-8 px-3 rounded-lg bg-white/[0.04] hover:bg-red-500/15 border border-white/[0.08] hover:border-red-500/30 text-xs font-medium text-zinc-400 hover:text-red-300 inline-flex items-center gap-1.5 ml-auto transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete Memory</span>
                      </button>
                    ) : (
                      <div className="w-full pt-2 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] text-red-300">
                          Deletes saved memory, note, and tags. Browsing history is retained.
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void onDeleteMemoryPermanently(item.memoryId!)}
                            className="h-7 px-2.5 rounded-md bg-red-600 hover:bg-red-500 text-[11px] font-medium text-white"
                          >
                            Confirm Permanent Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmPermanentDelete(false)}
                            className="h-7 px-2.5 rounded-md bg-white/[0.06] text-[11px] text-zinc-300"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* Personal Note */}
            <form
              onSubmit={(e) => void handleSaveNoteSubmit(e)}
              className="rounded-xl border border-white/[0.07] bg-[#10121B] p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <StickyNote className="w-3.5 h-3.5 text-indigo-400" />
                  <h3 className="text-xs font-semibold text-zinc-200">Personal Note</h3>
                </div>
                {item.note && (
                  <span className="text-[11px] font-mono text-zinc-500">
                    Updated {formatShortDate(item.note.updatedAt)}
                  </span>
                )}
              </div>

              <textarea
                rows={3}
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                placeholder="Write why this page matters, key takeaways, or follow-up ideas..."
                aria-label="Personal note"
                className="w-full rounded-lg bg-[#090A0F] border border-white/[0.08] px-3 py-2 text-xs text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500/60 resize-y"
              />

              <div className="flex items-center justify-between gap-2">
                <button
                  type="submit"
                  className="h-8 px-3 rounded-lg bg-white/[0.08] hover:bg-white/[0.13] border border-white/[0.09] text-xs font-medium text-zinc-100 transition-colors"
                >
                  {item.isSaved ? 'Save Note' : 'Save Memory & Note'}
                </button>
                {item.isSaved && item.memoryId && item.note && (
                  <button
                    type="button"
                    onClick={() => void onDeleteNote(item.memoryId!)}
                    className="h-8 px-2.5 rounded-lg text-xs text-zinc-400 hover:text-red-300 transition-colors"
                  >
                    Delete Note
                  </button>
                )}
              </div>
            </form>

            {/* Personal Tags */}
            <div className="rounded-xl border border-white/[0.07] bg-[#10121B] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Tag className="w-3.5 h-3.5 text-indigo-400" />
                  <h3 className="text-xs font-semibold text-zinc-200">Personal Tags</h3>
                </div>
                <span className="text-[11px] text-zinc-500">
                  {item.isSaved ? 'Autocomplete enabled' : 'Adding a tag saves memory'}
                </span>
              </div>

              {item.tags.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {item.tags.map((tag) => (
                    <div
                      key={tag.id}
                      className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.09] bg-[#090A0F] px-2.5 py-1 text-xs text-zinc-200"
                    >
                      <span>{tag.name}</span>
                      {item.memoryId && (
                        <button
                          type="button"
                          onClick={() => void onRemoveTag(item.memoryId!, tag.id)}
                          aria-label={`Remove tag ${tag.name}`}
                          className="text-zinc-500 hover:text-red-300"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-zinc-500">No personal tags assigned yet.</p>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleAddTagSubmit(tagDraft);
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={tagDraft}
                  onChange={(e) => setTagDraft(e.target.value)}
                  placeholder="Add or create tag (e.g. AI Research)..."
                  aria-label="Add personal tag"
                  className="flex-1 h-8 px-2.5 rounded-lg bg-[#090A0F] border border-white/[0.08] text-xs text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500/60"
                />
                <button
                  type="submit"
                  className="h-8 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] text-xs font-medium text-zinc-200 inline-flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </form>

              {tagSuggestions.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[11px] text-zinc-500">Suggestions:</span>
                  {tagSuggestions.map((sug) => (
                    <button
                      key={sug.id}
                      type="button"
                      onClick={() => void handleAddTagSubmit(sug.name)}
                      className="px-2 py-0.5 rounded bg-white/[0.04] hover:bg-indigo-500/15 border border-white/[0.07] text-[11px] text-zinc-300 hover:text-indigo-200 transition-colors"
                    >
                      + {sug.name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Collections (when saved) */}
            {item.isSaved && item.memoryId && (
              <div className="rounded-xl border border-white/[0.07] bg-[#10121B] p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <FolderOpen className="w-3.5 h-3.5 text-indigo-400" />
                  <h3 className="text-xs font-semibold text-zinc-200">Collections</h3>
                </div>

                <div className="flex flex-wrap gap-2">
                  {activeCollections.map((col) => {
                    const assigned = item.collectionIds.includes(col.id);
                    return (
                      <button
                        key={col.id}
                        type="button"
                        onClick={() =>
                          void onToggleCollection(item.memoryId!, col.id, !assigned)
                        }
                        className={`h-7 px-2.5 rounded-md border text-xs transition-colors ${
                          assigned
                            ? 'bg-indigo-500/15 border-indigo-500/35 text-indigo-200'
                            : 'bg-[#090A0F] border-white/[0.08] text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {col.name}
                      </button>
                    );
                  })}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!newCollectionName.trim()) return;
                    void onCreateCollection(newCollectionName.trim()).then(() =>
                      setNewCollectionName('')
                    );
                  }}
                  className="flex items-center gap-2 pt-1"
                >
                  <input
                    type="text"
                    value={newCollectionName}
                    onChange={(e) => setNewCollectionName(e.target.value)}
                    placeholder="Create new collection..."
                    aria-label="Create new collection"
                    className="flex-1 h-8 px-2.5 rounded-lg bg-[#090A0F] border border-white/[0.08] text-xs text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500/60"
                  />
                  <button
                    type="submit"
                    className="h-8 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] text-xs font-medium text-zinc-200"
                  >
                    Create
                  </button>
                </form>
              </div>
            )}

            {/* Related Memories */}
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
                <h3 className="text-xs font-semibold text-zinc-200">
                  Related Memories ({detail?.relatedMemories.length ?? 0})
                </h3>
              </div>

              {!detail || detail.relatedMemories.length === 0 ? (
                <p className="rounded-xl border border-white/[0.06] bg-[#10121B] px-4 py-4 text-xs text-zinc-500">
                  No closely related pages or saved memories found yet.
                </p>
              ) : (
                <div className="rounded-xl border border-white/[0.07] bg-[#10121B] divide-y divide-white/[0.05]">
                  {detail.relatedMemories.map((rel) => (
                    <button
                      key={rel.item.normalizedUrl}
                      type="button"
                      onClick={() => void onOpenRelated(rel.item.normalizedUrl)}
                      className="w-full text-left px-4 py-3 hover:bg-white/[0.03] transition-colors space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-medium text-zinc-200 truncate">
                          {rel.item.title}
                        </p>
                        <span className="text-[11px] font-mono text-zinc-500 shrink-0">
                          {rel.item.domain}
                        </span>
                      </div>
                      <p className="text-[11px] text-indigo-300/90">
                        {rel.reasons.join(' · ')}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </>
        ) : null}
      </aside>
    </div>
  );
}
