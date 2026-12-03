import type { Conversation, MessageTurn, PlatformId } from '../types';

export interface PlatformAdapter {
  readonly id: PlatformId;
  readonly name: string;
  /** Returns true if this adapter matches the given URL */
  matches(url: string): boolean;
  /** Quickly checks if the current document has extractable conversation turns */
  getQuickInfo(doc: Document, url: string): { title: string; turnCount: number };
  /** Extracts the full conversation from the document (with optional async API fallback) */
  extract(doc: Document, url: string): Promise<Conversation>;
}

export function cleanTitle(raw: string | null | undefined, suffixes: RegExp[]): string {
  let title = (raw ?? '').replace(/\s+/g, ' ').trim();
  for (const suffix of suffixes) {
    title = title.replace(suffix, '').trim();
  }
  return title || 'Untitled AI Chat';
}

export function countWords(turns: MessageTurn[]): number {
  const joined = turns.map((t) => t.markdown).join(' ').trim();
  if (!joined) return 0;
  // Count CJK characters individually + Latin/numeric words
  const cjk = (joined.match(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g) || []).length;
  const nonCjk = joined
    .replace(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g, ' ')
    .split(/\s+/)
    .filter(Boolean).length;
  return cjk + nonCjk;
}

export function deriveStableId(platform: PlatformId, url: string, fallbackSeed: string): string {
  try {
    const parsed = new URL(url);
    const segments = parsed.pathname.split('/').filter(Boolean);
    const last = segments[segments.length - 1];
    if (last && last.length >= 6 && !['chat', 'app', 'new', 'c'].includes(last.toLowerCase())) {
      return `${platform}:${last}`;
    }
  } catch {
    // ignore malformed URL
  }
  // Simple FNV-1a hash fallback
  let hash = 2166136261;
  const input = `${platform}:${url}:${fallbackSeed}`;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `${platform}:${(hash >>> 0).toString(36)}`;
}

/** Sort DOM nodes in exact document order */
export function sortNodesInDocumentOrder<T extends Element>(nodes: T[]): T[] {
  return [...nodes].sort((a, b) => {
    if (a === b) return 0;
    const pos = a.compareDocumentPosition(b);
    if (pos & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
    if (pos & Node.DOCUMENT_POSITION_PRECEDING) return 1;
    return 0;
  });
}

export function buildConversation(
  platform: PlatformId,
  title: string,
  url: string,
  turns: MessageTurn[],
  extractionMethod: 'api' | 'dom' | 'hybrid' = 'dom'
): Conversation {
  const cleanedTurns = turns
    .map((t, idx) => ({
      ...t,
      id: t.id || `turn-${idx + 1}`,
      markdown: t.markdown.trim(),
    }))
    .filter((t) => t.markdown.length > 0);

  return {
    id: deriveStableId(platform, url, title),
    platform,
    title: title.trim() || 'Untitled AI Chat',
    url,
    exportedAt: new Date().toISOString(),
    turns: cleanedTurns,
    metadata: {
      turnCount: cleanedTurns.length,
      wordCount: countWords(cleanedTurns),
      extractionMethod,
    },
  };
}
