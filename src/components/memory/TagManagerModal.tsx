import {
  Check,
  Download,
  FolderPlus,
  Pencil,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { MemoryCollection, MemoryTagWithCount } from '../../types/lifetabs';

interface TagManagerModalProps {
  open: boolean;
  tags: MemoryTagWithCount[];
  collections: MemoryCollection[];
  onClose: () => void;
  onRenameTag: (tagId: string, newName: string) => Promise<void>;
  onDeleteUnusedTag: (tagId: string) => Promise<boolean>;
  onCreateCollection: (name: string, description?: string) => Promise<void>;
  onExportMemories: () => Promise<string>;
  onImportMemories: (
    json: string
  ) => Promise<{ importedMemories: number; importedTags: number }>;
}

export function TagManagerModal({
  open,
  tags,
  collections,
  onClose,
  onRenameTag,
  onDeleteUnusedTag,
  onCreateCollection,
  onExportMemories,
  onImportMemories,
}: TagManagerModalProps) {
  const [editingTagId, setEditingTagId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState('');
  const [newCollectionName, setNewCollectionName] = useState('');
  const [newCollectionDesc, setNewCollectionDesc] = useState('');
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleRenameSubmit = async (tagId: string) => {
    const trimmed = editingName.trim();
    if (!trimmed) return;
    await onRenameTag(tagId, trimmed);
    setEditingTagId(null);
    setEditingName('');
    setFeedback({ kind: 'ok', text: `Updated tag to "${trimmed}".` });
  };

  const handleDeleteTag = async (tag: MemoryTagWithCount) => {
    const deleted = await onDeleteUnusedTag(tag.id);
    if (deleted) {
      setFeedback({ kind: 'ok', text: `Deleted unused tag "${tag.name}".` });
    } else {
      setFeedback({
        kind: 'err',
        text: `Cannot delete "${tag.name}" because it is assigned to ${tag.usageCount} saved memories.`,
      });
    }
  };

  const handleCreateCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCollectionName.trim()) return;
    await onCreateCollection(newCollectionName.trim(), newCollectionDesc.trim());
    setFeedback({ kind: 'ok', text: `Collection "${newCollectionName.trim()}" ready.` });
    setNewCollectionName('');
    setNewCollectionDesc('');
  };

  const handleExportClick = async () => {
    const json = await onExportMemories();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lifetabs-memories-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setFeedback({ kind: 'ok', text: 'Exported personal memories JSON archive.' });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = await onImportMemories(text);
      setFeedback({
        kind: 'ok',
        text: `Imported ${res.importedMemories} saved memories and ${res.importedTags} tags (duplicates skipped).`,
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to import memory archive.',
      });
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Manage tags, collections, and memory backups"
    >
      <div
        className="w-full max-w-2xl max-h-[85vh] rounded-2xl border border-white/[0.09] bg-[#0B0C13] shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-white/[0.07] flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-zinc-100">
              Tags, Collections &amp; Memory Backup
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              Organize personal tags, manage collections, or export/import saved memories locally
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close tag and backup manager"
            className="w-8 h-8 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] flex items-center justify-center text-zinc-400 hover:text-zinc-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {feedback && (
            <div
              className={`rounded-lg border px-3.5 py-2.5 text-xs ${
                feedback.kind === 'ok'
                  ? 'border-indigo-500/30 bg-indigo-500/10 text-indigo-200'
                  : 'border-red-500/30 bg-red-500/10 text-red-300'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {/* Export / Import */}
          <section className="rounded-xl border border-white/[0.07] bg-[#10121B] p-4 space-y-3">
            <div>
              <h3 className="text-xs font-semibold text-zinc-200">
                Portable Knowledge Base JSON
              </h3>
              <p className="text-[11px] text-zinc-400 mt-0.5">
                Exports saved memories, personal notes, tags, and collections without raw browsing history
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => void handleExportClick()}
                className="h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white inline-flex items-center gap-1.5 transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Memories JSON</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="h-8 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5 transition-colors"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Import Memories JSON</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={(e) => void handleFileChange(e)}
                className="hidden"
                aria-label="Select memory archive JSON file"
              />
            </div>
          </section>

          {/* Personal Tags */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Tag className="w-3.5 h-3.5 text-indigo-400" />
                <h3 className="text-xs font-semibold text-zinc-200">
                  Personal Tags ({tags.length})
                </h3>
              </div>
              <span className="text-[11px] text-zinc-500">
                Renaming to an existing tag merges both cleanly
              </span>
            </div>

            {tags.length === 0 ? (
              <p className="text-xs text-zinc-500 rounded-xl border border-white/[0.06] bg-[#10121B] px-4 py-5 text-center">
                No personal tags created yet. Add tags inside any memory detail drawer.
              </p>
            ) : (
              <div className="rounded-xl border border-white/[0.07] bg-[#10121B] divide-y divide-white/[0.05]">
                {tags.map((tag) => {
                  const isEditing = editingTagId === tag.id;
                  return (
                    <div
                      key={tag.id}
                      className="px-4 py-2.5 flex items-center justify-between gap-3"
                    >
                      {isEditing ? (
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void handleRenameSubmit(tag.id);
                          }}
                          className="flex-1 flex items-center gap-2"
                        >
                          <input
                            type="text"
                            value={editingName}
                            onChange={(e) => setEditingName(e.target.value)}
                            aria-label={`Rename tag ${tag.name}`}
                            className="flex-1 h-7 px-2.5 rounded-md bg-[#090A0F] border border-indigo-500/60 text-xs text-zinc-100 focus:outline-none"
                            autoFocus
                          />
                          <button
                            type="submit"
                            className="h-7 px-2.5 rounded-md bg-indigo-600 hover:bg-indigo-500 text-[11px] font-medium text-white inline-flex items-center gap-1"
                          >
                            <Check className="w-3 h-3" />
                            <span>Save</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingTagId(null);
                              setEditingName('');
                            }}
                            className="h-7 px-2 rounded-md text-[11px] text-zinc-400 hover:text-zinc-200"
                          >
                            Cancel
                          </button>
                        </form>
                      ) : (
                        <>
                          <div className="min-w-0 flex items-baseline gap-2.5">
                            <span className="text-xs font-medium text-zinc-200 truncate">
                              {tag.name}
                            </span>
                            <span className="text-[11px] font-mono tabular-nums text-zinc-500">
                              {tag.usageCount} {tag.usageCount === 1 ? 'memory' : 'memories'}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTagId(tag.id);
                                setEditingName(tag.name);
                              }}
                              aria-label={`Edit tag ${tag.name}`}
                              className="h-7 px-2 rounded-md bg-white/[0.04] hover:bg-white/[0.08] text-[11px] text-zinc-300 inline-flex items-center gap-1"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>Rename</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDeleteTag(tag)}
                              disabled={tag.usageCount > 0}
                              title={
                                tag.usageCount > 0
                                  ? 'Remove this tag from memories before deleting'
                                  : 'Delete unused tag'
                              }
                              aria-label={`Delete tag ${tag.name}`}
                              className="h-7 px-2 rounded-md bg-white/[0.04] hover:bg-red-500/15 text-[11px] text-zinc-400 hover:text-red-300 disabled:opacity-40 disabled:pointer-events-none inline-flex items-center gap-1"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Collections */}
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <FolderPlus className="w-3.5 h-3.5 text-indigo-400" />
              <h3 className="text-xs font-semibold text-zinc-200">
                Collections ({collections.length})
              </h3>
            </div>

            <div className="rounded-xl border border-white/[0.07] bg-[#10121B] divide-y divide-white/[0.05]">
              {collections.map((col) => (
                <div key={col.id} className="px-4 py-2.5">
                  <p className="text-xs font-medium text-zinc-200">{col.name}</p>
                  {col.description && (
                    <p className="text-[11px] text-zinc-500 mt-0.5">{col.description}</p>
                  )}
                </div>
              ))}
            </div>

            <form
              onSubmit={(e) => void handleCreateCollection(e)}
              className="grid grid-cols-1 sm:grid-cols-12 gap-2"
            >
              <input
                type="text"
                value={newCollectionName}
                onChange={(e) => setNewCollectionName(e.target.value)}
                placeholder="New collection name..."
                aria-label="New collection name"
                className="sm:col-span-5 h-8 px-2.5 rounded-lg bg-[#090A0F] border border-white/[0.08] text-xs text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500/60"
              />
              <input
                type="text"
                value={newCollectionDesc}
                onChange={(e) => setNewCollectionDesc(e.target.value)}
                placeholder="Short description (optional)"
                aria-label="Collection description"
                className="sm:col-span-5 h-8 px-2.5 rounded-lg bg-[#090A0F] border border-white/[0.08] text-xs text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500/60"
              />
              <button
                type="submit"
                className="sm:col-span-2 h-8 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] text-xs font-medium text-zinc-200"
              >
                Create
              </button>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}
