import { ArrowUp, BarChart3, MessageSquareText, SlidersHorizontal, Square, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type {
  AssistantSettings,
  AssistantWorkspaceData,
  SaveMemoryInput,
} from '../../types/lifetabs';
import { Button } from '../ui/Button';
import { AIBenchmarkPanel } from './AIBenchmarkPanel';
import { AssistantMessageBubble } from './AssistantMessageBubble';
import { AssistantSettingsModal } from './AssistantSettingsModal';
import { ConversationList } from './ConversationList';

interface AssistantViewProps {
  workspace: AssistantWorkspaceData | null;
  loading: boolean;
  asking: boolean;
  streamingText?: string;
  streamingLabel?: string | null;
  error: string | null;
  onSelectConversation: (conversationId: string) => void;
  onCreateConversation: () => void;
  onRenameConversation: (conversationId: string, title: string) => void;
  onDeleteConversation: (conversationId: string) => void;
  onClearConversations: () => Promise<void>;
  onAsk: (question: string) => Promise<void>;
  onCancel?: () => void;
  onRegenerate: () => Promise<void>;
  onUpdateSettings: (partial: Partial<AssistantSettings>) => Promise<void>;
  onDismissSuggestion: (suggestionId: string) => void;
  onOpenMemoryDetail: (normalizedUrl: string) => void;
  onSaveMemory: (input: SaveMemoryInput) => void;
  onGoToToday: () => void;
  reducedMotion?: boolean;
}

export function AssistantView({
  workspace,
  loading,
  asking,
  streamingText = '',
  streamingLabel = null,
  error,
  onSelectConversation,
  onCreateConversation,
  onRenameConversation,
  onDeleteConversation,
  onClearConversations,
  onAsk,
  onCancel,
  onRegenerate,
  onUpdateSettings,
  onDismissSuggestion,
  onOpenMemoryDetail,
  onSaveMemory,
  onGoToToday,
  reducedMotion = false,
}: AssistantViewProps) {
  const [input, setInput] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'chat' | 'benchmark'>('chat');
  const bottomRef = useRef<HTMLDivElement>(null);

  const messages = workspace?.messages ?? [];
  const suggestions = workspace?.suggestions ?? [];
  const settings = workspace?.settings;

  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;

  // Clean up any active streaming request when navigating away from LifeTabs AI
  useEffect(() => {
    return () => {
      onCancelRef.current?.();
    };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({
      behavior: reducedMotion ? 'auto' : 'smooth',
      block: 'end',
    });
  }, [messages.length, asking, streamingText, reducedMotion]);

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || asking) return;
    setInput('');
    await onAsk(trimmed);
  };

  if (loading && !workspace) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-14 rounded-xl border border-white/[0.06] bg-[#0E1017]" />
        <div className="grid grid-cols-1 lg:grid-cols-[18rem_1fr] gap-5">
          <div className="h-96 rounded-xl border border-white/[0.06] bg-[#0E1017]" />
          <div className="h-96 rounded-xl border border-white/[0.06] bg-[#0E1017]" />
        </div>
      </div>
    );
  }

  let latestAssistantId: string | null = null;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].role === 'assistant') {
      latestAssistantId = messages[i].id;
      break;
    }
  }

  return (
    <div className="space-y-5">
      {/* Workspace Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-zinc-100">LifeTabs AI</h1>
          <p className="text-xs text-zinc-400 mt-0.5">
            Ask natural-language questions across your local browsing history, topics, and saved
            memories.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex rounded-lg border border-white/[0.08] bg-[#0E1017] p-0.5">
            <button
              type="button"
              onClick={() => setActiveTab('chat')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                activeTab === 'chat'
                  ? 'bg-indigo-600 text-white'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              <MessageSquareText className="w-3.5 h-3.5" />
              <span>Chat</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('benchmark')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                activeTab === 'benchmark'
                  ? 'bg-indigo-600 text-white'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>AI Benchmark</span>
            </button>
          </div>
          {settings && activeTab === 'chat' && (
            <span className="text-[11px] font-mono text-zinc-400">
              {settings.cloudAiEnabled
                ? `Mode: Optional AI (${settings.modelId ?? 'gemini-helium'})`
                : 'Mode: Local Assistant · Offline'}
            </span>
          )}
          <Button variant="secondary" size="sm" onClick={() => setSettingsOpen(true)}>
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Assistant Privacy</span>
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-300">
          {error}
        </div>
      )}

      {activeTab === 'benchmark' ? (
        <AIBenchmarkPanel />
      ) : (
      <>
      {/* Main Split Workspace */}
      <div className="flex flex-col lg:flex-row gap-5 items-stretch">
        <ConversationList
          conversations={workspace?.conversations ?? []}
          activeConversationId={workspace?.activeConversationId ?? null}
          onSelect={onSelectConversation}
          onCreateNew={onCreateConversation}
          onRename={onRenameConversation}
          onDelete={onDeleteConversation}
          onClearAll={() => void onClearConversations()}
        />

        {/* Active Chat Thread */}
        <section
          aria-label="Assistant conversation"
          className="flex-1 min-w-0 rounded-xl border border-white/[0.07] bg-[#0B0C12] flex flex-col min-h-[600px] max-h-[720px]"
        >
          {/* Thread body */}
          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            {!workspace?.hasAnyHistory ? (
              <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto py-12 space-y-3">
                <div className="w-10 h-10 rounded-lg border border-white/[0.08] bg-[#11131B] flex items-center justify-center">
                  <MessageSquareText className="w-5 h-5 text-indigo-400" />
                </div>
                <h2 className="text-sm font-semibold text-zinc-100">
                  No local browsing history indexed yet
                </h2>
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Import your Chrome history or browse with collection enabled so LifeTabs AI can
                  search your pages, topics, and saved memories locally.
                </p>
                <Button variant="primary" size="sm" onClick={onGoToToday}>
                  Go to Today Overview
                </Button>
              </div>
            ) : messages.length === 0 ? (
              <div className="max-w-2xl mx-auto py-6 space-y-5">
                <div className="space-y-1.5">
                  <h2 className="text-base font-semibold text-zinc-100">
                    What would you like to recall from your digital life?
                  </h2>
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    Every answer is grounded in your local IndexedDB vault with verified source
                    links and multi-turn follow-ups.
                  </p>
                </div>

                {suggestions.length > 0 && (
                  <div className="space-y-2.5">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">
                      Grounded in your recent browsing
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {suggestions.map((sug) => (
                        <div
                          key={sug.id}
                          className="rounded-lg border border-white/[0.07] bg-[#11131B] p-3 flex items-start justify-between gap-2 hover:border-indigo-500/40 transition-colors"
                        >
                          <button
                            type="button"
                            onClick={() => void onAsk(sug.question)}
                            className="flex-1 min-w-0 text-left space-y-1 focus-visible:outline-none"
                          >
                            <p className="text-xs font-medium text-zinc-100 leading-snug">
                              {sug.question}
                            </p>
                            <p className="text-[11px] text-zinc-500">{sug.rationale}</p>
                          </button>
                          <button
                            type="button"
                            onClick={() => onDismissSuggestion(sug.id)}
                            aria-label={`Dismiss suggestion: ${sug.question}`}
                            className="p-1 text-zinc-600 hover:text-zinc-300 shrink-0"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <>
                {messages.map((msg) => (
                  <AssistantMessageBubble
                    key={msg.id}
                    message={msg}
                    isLatestAssistant={msg.id === latestAssistantId}
                    regenerating={asking}
                    onRegenerate={() => void onRegenerate()}
                    onSelectFollowUp={(q) => void onAsk(q)}
                    onOpenMemoryDetail={onOpenMemoryDetail}
                    onSaveMemory={onSaveMemory}
                  />
                ))}

                {asking && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="rounded-xl border border-indigo-500/25 bg-[#0E1017] p-4 max-w-3xl space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-[11px] font-mono text-indigo-300">
                        {streamingLabel || 'Searching local browsing memory…'}
                      </p>
                      {onCancel && (
                        <button
                          type="button"
                          onClick={onCancel}
                          className="inline-flex items-center gap-1 text-[11px] font-mono text-zinc-400 hover:text-zinc-100 transition-colors"
                        >
                          <Square className="w-2.5 h-2.5 fill-current" />
                          <span>Stop</span>
                        </button>
                      )}
                    </div>
                    {streamingText ? (
                      <p className="text-[13px] text-zinc-100 leading-relaxed whitespace-pre-wrap break-words">
                        {streamingText}
                        <span
                          aria-hidden="true"
                          className="inline-block w-1.5 h-3.5 ml-0.5 bg-indigo-400 align-middle animate-pulse"
                        />
                      </p>
                    ) : (
                      <div className="space-y-2 animate-pulse">
                        <div className="h-3 bg-white/[0.06] rounded w-3/4" />
                        <div className="h-3 bg-white/[0.04] rounded w-1/2" />
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Quick follow-up suggestions when thread already has messages */}
          {messages.length > 0 && suggestions.length > 0 && (
            <div className="px-4 py-2 border-t border-white/[0.05] flex items-center gap-2 overflow-x-auto">
              <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-500 shrink-0">
                Try:
              </span>
              {suggestions.slice(0, 3).map((sug) => (
                <button
                  key={sug.id}
                  type="button"
                  disabled={asking}
                  onClick={() => void onAsk(sug.question)}
                  className="px-2.5 py-1 rounded-md border border-white/[0.07] bg-[#11131B] hover:border-indigo-500/40 text-[11px] text-zinc-300 hover:text-white whitespace-nowrap shrink-0 transition-colors"
                >
                  {sug.question}
                </button>
              ))}
            </div>
          )}

          {/* Composer */}
          {settings && (
            <div className="px-4 py-1.5 border-t border-white/[0.05] bg-[#0B0C12] flex items-center justify-between gap-2 text-[10px] font-mono">
              {settings.cloudAiEnabled && settings.provider === 'gemini' ? (
                <span className="text-indigo-300/90">
                  Next request will use Gemini ({settings.modelId ?? 'gemini-helium'}) via server proxy — minimized context only
                  {settings.privacyPreferences.includePinnedMemories ? ', pinned allowed' : ', pinned excluded'}
                  {settings.privacyPreferences.includeNotes ? ', notes allowed' : ', notes excluded'}.
                </span>
              ) : (
                <span className="text-zinc-500">
                  Local Assistant active — 100% offline on-device processing.
                </span>
              )}
            </div>
          )}
          <form
            onSubmit={handleSubmit}
            className="p-3.5 border-t border-white/[0.07] bg-[#0E1017] rounded-b-xl flex items-end gap-2.5"
          >
            <textarea
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSubmit();
                }
              }}
              placeholder="Ask about your history, topics, domains, trends, or saved memories... (Enter to send)"
              aria-label="Ask LifeTabs AI a question"
              disabled={asking}
              className="flex-1 min-w-0 resize-none rounded-lg bg-[#11131B] border border-white/[0.08] px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-indigo-500/60"
            />
            {asking && onCancel ? (
              <Button
                type="button"
                variant="secondary"
                onClick={onCancel}
                aria-label="Stop generating"
              >
                <Square className="w-3 h-3 fill-current" />
                <span>Stop</span>
              </Button>
            ) : (
              <Button
                type="submit"
                variant="primary"
                disabled={!input.trim() || asking}
                aria-label="Send question"
              >
                <ArrowUp className="w-3.5 h-3.5" />
                <span>Ask</span>
              </Button>
            )}
          </form>
        </section>
      </div>
      </>
      )}

      {settings && (
        <AssistantSettingsModal
          open={settingsOpen}
          settings={settings}
          onClose={() => setSettingsOpen(false)}
          onUpdateSettings={onUpdateSettings}
          onClearConversations={onClearConversations}
        />
      )}
    </div>
  );
}
