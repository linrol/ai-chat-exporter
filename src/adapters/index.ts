import type { Conversation, PlatformId } from '../types';
import { chatgptAdapter } from './chatgpt';
import { claudeAdapter } from './claude';
import { geminiAdapter } from './gemini';
import type { PlatformAdapter } from './types';

export const ADAPTERS: PlatformAdapter[] = [
  chatgptAdapter,
  claudeAdapter,
  geminiAdapter,
];

export function getAdapterForUrl(url: string): PlatformAdapter | null {
  for (const adapter of ADAPTERS) {
    if (adapter.matches(url)) {
      return adapter;
    }
  }
  return null;
}

export function detectPlatform(url: string): PlatformId | null {
  return getAdapterForUrl(url)?.id ?? null;
}

export async function extractConversationFromDocument(
  doc: Document,
  url: string
): Promise<Conversation> {
  const adapter = getAdapterForUrl(url);
  if (!adapter) {
    throw new Error('Unsupported page. Open a conversation on ChatGPT, Claude, or Gemini.');
  }
  const conversation = await adapter.extract(doc, url);
  if (conversation.turns.length === 0) {
    throw new Error(
      `No messages found on this ${adapter.name} page. Open an active conversation and try again.`
    );
  }
  return conversation;
}

export { chatgptAdapter, claudeAdapter, geminiAdapter };
export type { PlatformAdapter };
