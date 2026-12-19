import {
  db,
  DEFAULT_ASSISTANT_SETTINGS,
  ensureSeededAssistantSettings,
} from '../../db/schema';
import type {
  AssistantMessageMetadata,
  AssistantSettings,
  AssistantSourceReference,
  Conversation,
  ConversationMessage,
} from '../../types/lifetabs';

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function deriveConversationTitle(firstQuestion: string): string {
  const cleaned = firstQuestion.trim().replace(/\s+/g, ' ');
  if (!cleaned) return 'New Conversation';
  return cleaned.length > 56 ? `${cleaned.slice(0, 53)}...` : cleaned;
}

export async function listConversationsFromDB(): Promise<Conversation[]> {
  return db.conversations.orderBy('lastMessageAt').reverse().toArray();
}

export async function getConversationMessagesFromDB(
  conversationId: string
): Promise<ConversationMessage[]> {
  return db.conversationMessages
    .where('[conversationId+createdAt]')
    .between([conversationId, 0], [conversationId, Number.MAX_SAFE_INTEGER], true, true)
    .toArray();
}

export async function createConversationInDB(title = 'New Conversation'): Promise<Conversation> {
  const now = Date.now();
  const convo: Conversation = {
    id: makeId('conv'),
    title: title.trim() || 'New Conversation',
    createdAt: now,
    updatedAt: now,
    lastMessageAt: now,
    messageCount: 0,
  };
  await db.conversations.put(convo);
  return convo;
}

export async function renameConversationInDB(
  conversationId: string,
  newTitle: string
): Promise<Conversation | null> {
  const existing = await db.conversations.get(conversationId);
  if (!existing) return null;
  const trimmed = newTitle.trim().slice(0, 80);
  if (!trimmed) return existing;
  const updated: Conversation = {
    ...existing,
    title: trimmed,
    updatedAt: Date.now(),
  };
  await db.conversations.put(updated);
  return updated;
}

/**
 * Deletes only the conversation and its messages; never touches visits or saved memories.
 */
export async function deleteConversationInDB(conversationId: string): Promise<void> {
  await db.transaction('rw', [db.conversations, db.conversationMessages], async () => {
    await db.conversationMessages.where('conversationId').equals(conversationId).delete();
    await db.conversations.delete(conversationId);
  });
}

/**
 * Clears all LifeTabs AI conversations; never touches visits or saved memories.
 */
export async function clearAllConversationsInDB(): Promise<void> {
  await db.transaction('rw', [db.conversations, db.conversationMessages], async () => {
    await db.conversationMessages.clear();
    await db.conversations.clear();
  });
}

export async function appendConversationTurnInDB(options: {
  conversationId?: string | null;
  userText: string;
  assistantText: string;
  sources: AssistantSourceReference[];
  metadata: AssistantMessageMetadata;
  nowMs?: number;
}): Promise<{
  conversation: Conversation;
  userMessage: ConversationMessage;
  assistantMessage: ConversationMessage;
}> {
  const now = options.nowMs ?? Date.now();
  let convo = options.conversationId
    ? await db.conversations.get(options.conversationId)
    : undefined;

  if (!convo) {
    convo = {
      id: options.conversationId || makeId('conv'),
      title: deriveConversationTitle(options.userText),
      createdAt: now,
      updatedAt: now,
      lastMessageAt: now + 1,
      messageCount: 0,
    };
  } else if (convo.messageCount === 0 && convo.title === 'New Conversation') {
    convo = { ...convo, title: deriveConversationTitle(options.userText) };
  }

  const userMessage: ConversationMessage = {
    id: makeId('msg_u'),
    conversationId: convo.id,
    role: 'user',
    content: options.userText,
    createdAt: now,
    referencedEntityIds: [],
  };

  // Store only compact referenced entity IDs & top bounded sources — never full DB records
  const assistantMessage: ConversationMessage = {
    id: makeId('msg_a'),
    conversationId: convo.id,
    role: 'assistant',
    content: options.assistantText,
    createdAt: now + 1,
    referencedEntityIds: options.sources.map((s) => s.normalizedUrl),
    sources: options.sources.slice(0, 8),
    metadata: options.metadata,
  };

  const updatedConvo: Conversation = {
    ...convo,
    updatedAt: now + 1,
    lastMessageAt: now + 1,
    messageCount: convo.messageCount + 2,
  };

  await db.transaction('rw', [db.conversations, db.conversationMessages], async () => {
    await db.conversations.put(updatedConvo);
    await db.conversationMessages.bulkPut([userMessage, assistantMessage]);
  });

  return { conversation: updatedConvo, userMessage, assistantMessage };
}

export async function replaceAssistantMessageInDB(options: {
  conversationId: string;
  targetMessageId?: string;
  assistantText: string;
  sources: AssistantSourceReference[];
  metadata: AssistantMessageMetadata;
  nowMs?: number;
}): Promise<ConversationMessage | null> {
  const now = options.nowMs ?? Date.now();
  const convo = await db.conversations.get(options.conversationId);
  if (!convo) return null;

  const existing = options.targetMessageId
    ? await db.conversationMessages.get(options.targetMessageId)
    : undefined;

  const assistantMessage: ConversationMessage = {
    id: existing?.id ?? makeId('msg_a'),
    conversationId: convo.id,
    role: 'assistant',
    content: options.assistantText,
    createdAt: existing?.createdAt ?? now,
    referencedEntityIds: options.sources.map((s) => s.normalizedUrl),
    sources: options.sources.slice(0, 8),
    metadata: options.metadata,
  };

  const updatedConvo: Conversation = {
    ...convo,
    updatedAt: now,
    lastMessageAt: Math.max(convo.lastMessageAt, assistantMessage.createdAt),
    messageCount: existing ? convo.messageCount : convo.messageCount + 1,
  };

  await db.transaction('rw', [db.conversations, db.conversationMessages], async () => {
    await db.conversations.put(updatedConvo);
    await db.conversationMessages.put(assistantMessage);
  });

  return assistantMessage;
}

export async function getAssistantSettingsFromDB(): Promise<AssistantSettings> {
  return ensureSeededAssistantSettings();
}

export async function updateAssistantSettingsInDB(
  partial: Partial<AssistantSettings>
): Promise<AssistantSettings> {
  const current = await ensureSeededAssistantSettings();
  const next: AssistantSettings = {
    ...DEFAULT_ASSISTANT_SETTINGS,
    ...current,
    ...partial,
    id: 'primary',
    privacyPreferences: {
      ...DEFAULT_ASSISTANT_SETTINGS.privacyPreferences,
      ...current.privacyPreferences,
      ...(partial.privacyPreferences ?? {}),
      excludeSensitiveAndExcludedDomains: true,
    },
    dismissedSuggestionIds:
      partial.dismissedSuggestionIds ?? current.dismissedSuggestionIds ?? [],
    updatedAt: Date.now(),
  };

  // Enforce strict opt-in invariant: if cloudAiEnabled is false, mode/provider must stay local
  if (!next.cloudAiEnabled) {
    next.mode = 'local';
    next.provider = 'local';
  }

  await db.assistantSettings.put(next);
  return next;
}

export async function dismissAssistantSuggestionInDB(
  suggestionId: string
): Promise<AssistantSettings> {
  const current = await ensureSeededAssistantSettings();
  const nextIds = Array.from(new Set([...(current.dismissedSuggestionIds ?? []), suggestionId]));
  return updateAssistantSettingsInDB({ dismissedSuggestionIds: nextIds });
}
