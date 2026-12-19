import { Check, Code2, Copy, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import type { ConversationMessage, SaveMemoryInput } from '../../types/lifetabs';
import { formatTimeOfDay } from '../shared/Formatters';
import { AssistantSourceCard } from './AssistantSourceCard';

interface AssistantMessageBubbleProps {
  message: ConversationMessage;
  isLatestAssistant: boolean;
  regenerating: boolean;
  onRegenerate: () => void;
  onSelectFollowUp?: (question: string) => void;
  onOpenMemoryDetail: (normalizedUrl: string) => void;
  onSaveMemory: (input: SaveMemoryInput) => void;
}

export function AssistantMessageBubble({
  message,
  isLatestAssistant,
  regenerating,
  onRegenerate,
  onSelectFollowUp,
  onOpenMemoryDetail,
  onSaveMemory,
}: AssistantMessageBubbleProps) {
  const [copied, setCopied] = useState(false);
  const [showJson, setShowJson] = useState(false);

  if (message.role === 'user') {
    return (
      <div className="flex justify-end">
        <div className="max-w-2xl rounded-xl border border-indigo-500/30 bg-indigo-600/15 px-4 py-3 text-xs text-zinc-100 leading-relaxed">
          <p className="whitespace-pre-wrap break-words">{message.content}</p>
          <p className="text-[10px] font-mono tabular-nums text-indigo-300/70 mt-1.5 text-right">
            You · {formatTimeOfDay(message.createdAt)}
          </p>
        </div>
      </div>
    );
  }

  const meta = message.metadata;
  const sections = meta?.sections ?? [];
  const sources = message.sources ?? [];
  const isCloudValidated = meta?.modeUsed === 'optional_ai' && !meta?.fallbackUsed;

  const structuredPayload = {
    status: meta?.error
      ? 'error'
      : meta?.insufficientData
        ? 'insufficient_evidence'
        : 'success',
    answer: message.content,
    insights: meta?.structuredHighlights ?? [],
    suggestedActions: meta?.followUpSuggestions ?? [],
    sources: sources.map((s) => s.id),
  };

  const handleCopy = async () => {
    try {
      const sourceLines = sources.map((s) => `- ${s.title} (${s.url})`).join('\n');
      const payload = sourceLines
        ? `${message.content}\n\nSources:\n${sourceLines}`
        : message.content;
      await navigator.clipboard.writeText(payload);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API unavailable; ignore gracefully
    }
  };

  return (
    <div className="flex justify-start">
      <div className="w-full max-w-3xl rounded-xl border border-white/[0.08] bg-[#0E1017] p-5 space-y-4">
        {/* Header metadata row */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500">
          <p className="font-mono">
            <span className="text-indigo-300 font-medium">LifeTabs AI</span>
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span>
              {meta?.modeUsed === 'optional_ai' && !meta?.fallbackUsed
                ? meta.modelUsed || 'Gemini Flash'
                : 'Local Assistant (Offline)'}
            </span>
            {meta?.streamingUsed && !meta?.fallbackUsed && (
              <>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span>streamed</span>
              </>
            )}
            {typeof meta?.validationRetries === 'number' && meta.validationRetries > 0 && (
              <>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span className="text-amber-300/90 tabular-nums">
                  validated ({meta.validationRetries} {meta.validationRetries === 1 ? 'retry' : 'retries'})
                </span>
              </>
            )}
            {meta?.latencyMs ? (
              <>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span className="tabular-nums">{meta.latencyMs}ms</span>
              </>
            ) : null}
            {typeof meta?.tokenUsage?.totalTokens === 'number' && meta.tokenUsage.totalTokens > 0 ? (
              <>
                <span className="mx-1.5" aria-hidden="true">·</span>
                <span className="tabular-nums">{meta.tokenUsage.totalTokens} tokens</span>
              </>
            ) : null}
          </p>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setShowJson((prev) => !prev)}
              aria-expanded={showJson}
              className={`inline-flex items-center gap-1 text-[11px] transition-colors ${
                showJson
                  ? 'text-emerald-300'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              <Code2 className="w-3 h-3" />
              <span>{showJson ? 'Hide JSON' : 'View JSON'}</span>
            </button>

            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-zinc-100 transition-colors"
            >
              {copied ? (
                <>
                  <Check className="w-3 h-3 text-emerald-400" />
                  <span className="text-emerald-300">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" />
                  <span>Copy</span>
                </>
              )}
            </button>

            {isLatestAssistant && (
              <button
                type="button"
                onClick={onRegenerate}
                disabled={regenerating}
                className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-zinc-100 disabled:opacity-50 transition-colors"
              >
                <RotateCcw className={`w-3 h-3 ${regenerating ? 'animate-spin' : ''}`} />
                <span>Regenerate</span>
              </button>
            )}
          </div>
        </div>

        {/* Fallback notice if Optional AI fell back cleanly */}
        {meta?.fallbackUsed && meta.fallbackReason && (
          <p className="text-[11px] text-amber-300/90 bg-amber-500/10 border border-amber-500/20 rounded-lg px-3 py-2">
            {meta.fallbackReason}
          </p>
        )}

        {/* Collapsible schema-validated JSON payload */}
        {showJson && (
          <div className="rounded-lg border border-white/[0.08] bg-[#08090D] p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p
                className={`text-[10px] font-mono uppercase tracking-wider ${
                  isCloudValidated ? 'text-emerald-300/90' : 'text-zinc-400'
                }`}
              >
                {isCloudValidated
                  ? 'Validated Gemini JSON Response'
                  : 'Structured Local JSON Response'}
              </p>
              <span className="text-[10px] font-mono text-zinc-500 tabular-nums">
                strict 5-field schema ·{' '}
                {typeof meta?.validationRetries === 'number'
                  ? `${meta.validationRetries} ${meta.validationRetries === 1 ? 'retry' : 'retries'}`
                  : '0 retries'}
              </span>
            </div>
            <pre className="text-[11px] font-mono text-zinc-200 overflow-x-auto leading-relaxed whitespace-pre-wrap break-words">
              {JSON.stringify(structuredPayload, null, 2)}
            </pre>
          </div>
        )}

        {/* Primary grounded answer */}
        <div className="text-[13px] text-zinc-100 leading-relaxed whitespace-pre-wrap break-words">
          {message.content}
        </div>

        {/* Structured highlights from validated JSON output */}
        {meta?.structuredHighlights && meta.structuredHighlights.length > 0 && (
          <div className="rounded-lg border border-white/[0.06] bg-[#11131B] px-3.5 py-3 space-y-1.5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
              Key Highlights
            </p>
            <ul className="space-y-1 text-xs text-zinc-200 list-disc pl-4">
              {meta.structuredHighlights.map((item, idx) => (
                <li key={`${idx}_${item.slice(0, 16)}`}>{item}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Structured analytical sections */}
        {sections.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
            {sections.map((section) => (
              <div
                key={section.id}
                className="rounded-lg border border-white/[0.06] bg-[#11131B] p-3 space-y-2"
              >
                <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                  {section.title}
                </p>
                {section.kind === 'stats' ? (
                  <div className="grid grid-cols-2 gap-2.5">
                    {section.items.map((item) => (
                      <div key={item.label}>
                        <p className="text-base font-semibold font-mono tabular-nums text-zinc-100">
                          {item.value}
                        </p>
                        <p className="text-[11px] text-zinc-500">{item.label}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="divide-y divide-white/[0.05]">
                    {section.items.map((item) => (
                      <div
                        key={item.label}
                        className="py-1.5 flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="text-zinc-200 truncate flex items-center gap-2 min-w-0">
                          {item.color && (
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: item.color }}
                              aria-hidden="true"
                            />
                          )}
                          <span className="truncate">{item.label}</span>
                        </span>
                        <span className="font-mono tabular-nums text-[11px] text-zinc-400 shrink-0">
                          {item.value}
                          {item.detail ? ` · ${item.detail}` : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Verified Source Cards */}
        {sources.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-white/[0.06]">
            <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">
              Verified Sources ({sources.length})
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {sources.map((source) => (
                <AssistantSourceCard
                  key={source.id}
                  source={source}
                  onOpenMemoryDetail={onOpenMemoryDetail}
                  onSaveMemory={onSaveMemory}
                />
              ))}
            </div>
          </div>
        )}

        {/* Grounded follow-up chips */}
        {onSelectFollowUp &&
          meta?.followUpSuggestions &&
          meta.followUpSuggestions.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/[0.06]">
              <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-500">
                Follow up:
              </span>
              {meta.followUpSuggestions.slice(0, 3).map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={regenerating}
                  onClick={() => onSelectFollowUp(q)}
                  className="px-2.5 py-1 rounded-md border border-white/[0.07] bg-[#11131B] hover:border-indigo-500/40 text-[11px] text-zinc-300 hover:text-white disabled:opacity-50 transition-colors"
                >
                  {q}
                </button>
              ))}
            </div>
          )}
      </div>
    </div>
  );
}
