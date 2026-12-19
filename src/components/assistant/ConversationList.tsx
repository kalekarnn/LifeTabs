import { Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import type { Conversation } from '../../types/lifetabs';
import { formatRelativeTime } from '../shared/Formatters';
import { Button } from '../ui/Button';

interface ConversationListProps {
  conversations: Conversation[];
  activeConversationId: string | null;
  onSelect: (conversationId: string) => void;
  onCreateNew: () => void;
  onRename: (conversationId: string, title: string) => void;
  onDelete: (conversationId: string) => void;
  onClearAll: () => void;
}

export function ConversationList({
  conversations,
  activeConversationId,
  onSelect,
  onCreateNew,
  onRename,
  onDelete,
  onClearAll,
}: ConversationListProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const commitRename = (conversationId: string) => {
    const trimmed = draftTitle.trim();
    if (trimmed) {
      onRename(conversationId, trimmed);
    }
    setEditingId(null);
  };

  return (
    <aside
      aria-label="Conversations"
      className="w-full lg:w-72 shrink-0 rounded-xl border border-white/[0.07] bg-[#0E1017] flex flex-col max-h-[720px]"
    >
      <div className="p-3.5 border-b border-white/[0.06] flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-zinc-200">Conversations</span>
        <Button variant="primary" size="sm" onClick={onCreateNew}>
          <Plus className="w-3.5 h-3.5" />
          <span>New Chat</span>
        </Button>
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-white/[0.05] p-2 space-y-1">
        {conversations.length === 0 ? (
          <div className="p-4 text-center space-y-1.5">
            <p className="text-xs text-zinc-400">No saved conversations yet</p>
            <p className="text-[11px] text-zinc-500">
              Ask a question below to start a thread stored locally in IndexedDB.
            </p>
          </div>
        ) : (
          conversations.map((convo) => {
            const isActive = convo.id === activeConversationId;
            const isEditing = editingId === convo.id;
            const isConfirmingDelete = confirmDeleteId === convo.id;

            return (
              <div
                key={convo.id}
                className={`rounded-lg p-2.5 transition-colors ${
                  isActive
                    ? 'bg-white/[0.07] border border-white/[0.1]'
                    : 'hover:bg-white/[0.03] border border-transparent'
                }`}
              >
                {isEditing ? (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={draftTitle}
                      onChange={(e) => setDraftTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitRename(convo.id);
                        if (e.key === 'Escape') setEditingId(null);
                      }}
                      aria-label="Rename conversation title"
                      autoFocus
                      className="flex-1 min-w-0 h-7 px-2 rounded bg-[#090A0F] border border-indigo-500/60 text-xs text-zinc-100 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => commitRename(convo.id)}
                      aria-label="Save conversation name"
                      className="p-1 text-emerald-400 hover:text-emerald-300"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      aria-label="Cancel rename"
                      className="p-1 text-zinc-400 hover:text-zinc-200"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSelect(convo.id)}
                      className="flex-1 min-w-0 text-left focus-visible:outline-none"
                    >
                      <p className="text-xs font-medium text-zinc-100 truncate">{convo.title}</p>
                      <p className="text-[11px] text-zinc-500 mt-0.5 font-mono tabular-nums">
                        {convo.messageCount} msg{convo.messageCount === 1 ? '' : 's'} ·{' '}
                        {formatRelativeTime(convo.lastMessageAt)}
                      </p>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(convo.id);
                          setDraftTitle(convo.title);
                          setConfirmDeleteId(null);
                        }}
                        aria-label={`Rename ${convo.title}`}
                        className="p-1 text-zinc-500 hover:text-zinc-200 transition-colors"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      {isConfirmingDelete ? (
                        <button
                          type="button"
                          onClick={() => {
                            onDelete(convo.id);
                            setConfirmDeleteId(null);
                          }}
                          className="px-1.5 py-0.5 rounded bg-red-500/20 text-[10px] font-medium text-red-300 hover:bg-red-500/30"
                        >
                          Delete
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(convo.id)}
                          aria-label={`Delete ${convo.title}`}
                          className="p-1 text-zinc-500 hover:text-red-300 transition-colors"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {conversations.length > 0 && (
        <div className="p-3 border-t border-white/[0.06] flex items-center justify-between gap-2">
          {!confirmClearAll ? (
            <button
              type="button"
              onClick={() => setConfirmClearAll(true)}
              className="text-[11px] text-zinc-500 hover:text-red-300 inline-flex items-center gap-1.5 transition-colors"
            >
              <Trash2 className="w-3 h-3" />
              <span>Clear conversations</span>
            </button>
          ) : (
            <div className="flex items-center justify-between w-full gap-2">
              <span className="text-[11px] text-zinc-400">Delete chats only?</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onClearAll();
                    setConfirmClearAll(false);
                  }}
                  className="px-2 py-1 rounded bg-red-500/20 text-[11px] font-medium text-red-300 hover:bg-red-500/30"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(false)}
                  className="px-2 py-1 rounded text-[11px] text-zinc-400 hover:text-zinc-200"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
