import type { Conversation, MessageRole, MessageTurn } from '../types';
import { domToMarkdown } from './domToMarkdown';
import {
  buildConversation,
  cleanTitle,
  sortNodesInDocumentOrder,
  type PlatformAdapter,
} from './types';

const TITLE_SUFFIXES = [
  /\s*[|\-–—]\s*Google Gemini$/i,
  /\s*[|\-–—]\s*Gemini$/i,
  /^Google Gemini\s*[|\-–—]\s*/i,
  /^Gemini\s*[|\-–—]\s*/i,
];

function extractTitle(doc: Document): string {
  const activeConv =
    doc.querySelector('.conversation-title') ||
    doc.querySelector('[data-test-id="conversation-title"]') ||
    doc.querySelector('.selected .conversation-title');
  const candidate = activeConv?.textContent?.trim() || doc.title;
  const cleaned = cleanTitle(candidate, TITLE_SUFFIXES);
  if (cleaned === 'Google Gemini' || cleaned === 'Gemini') {
    const firstQuery = doc.querySelector('user-query .query-text, user-query');
    const fallback = (firstQuery?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 64);
    return fallback || 'Untitled Gemini Chat';
  }
  return cleaned;
}

function cleanGeminiElement(el: Element): Element {
  const clone = el.cloneNode(true) as Element;
  clone
    .querySelectorAll(
      'button, mat-icon, .response-footer, .message-actions, .source-inline-chip, .sr-only, .cdk-visually-hidden'
    )
    .forEach((n) => n.remove());
  return clone;
}

function extractTurnsFromDom(doc: Document): MessageTurn[] {
  const turns: MessageTurn[] = [];

  // Strategy 1: Custom web components used by gemini.google.com (<user-query> & <model-response>)
  const userNodes = Array.from(
    doc.querySelectorAll('user-query, [data-test-id="user-query"]')
  );
  const modelNodes = Array.from(
    doc.querySelectorAll('model-response, [data-test-id="model-response"]')
  );

  const tagged: Array<{ el: Element; role: MessageRole }> = [
    ...userNodes.map((el) => ({ el, role: 'user' as const })),
    ...modelNodes.map((el) => ({ el, role: 'assistant' as const })),
  ];

  if (tagged.length > 0) {
    const ordered = sortNodesInDocumentOrder(tagged.map((t) => t.el));
    const roleMap = new Map(tagged.map((t) => [t.el, t.role]));

    ordered.forEach((el, index) => {
      const role = roleMap.get(el) ?? 'assistant';
      const contentRoot =
        role === 'user'
          ? el.querySelector('.query-text, .query-content') || el
          : el.querySelector('message-content .markdown, .markdown-main-panel, .model-response-text, message-content') ||
            el;

      const cleaned = cleanGeminiElement(contentRoot);
      const markdown =
        role === 'user' && !contentRoot.querySelector('pre, table, ul, ol')
          ? (cleaned.textContent || '').replace(/\r\n/g, '\n').trim()
          : domToMarkdown(cleaned);

      if (!markdown) return;

      turns.push({
        id: `gemini-turn-${index + 1}`,
        role,
        markdown,
      });
    });

    if (turns.length > 0) return turns;
  }

  // Strategy 2: Fallback to .conversation-container blocks
  const containers = Array.from(doc.querySelectorAll('.conversation-container'));
  containers.forEach((container, idx) => {
    const q = container.querySelector('.query-text, .user-query-container');
    if (q) {
      const md = domToMarkdown(cleanGeminiElement(q));
      if (md) turns.push({ id: `gemini-q-${idx + 1}`, role: 'user', markdown: md });
    }
    const r = container.querySelector('.markdown, .model-response-text');
    if (r) {
      const md = domToMarkdown(cleanGeminiElement(r));
      if (md) turns.push({ id: `gemini-r-${idx + 1}`, role: 'assistant', markdown: md });
    }
  });

  return turns;
}

export const geminiAdapter: PlatformAdapter = {
  id: 'gemini',
  name: 'Gemini',

  matches(url: string): boolean {
    try {
      const host = new URL(url).hostname.toLowerCase();
      return host === 'gemini.google.com';
    } catch {
      return false;
    }
  },

  getQuickInfo(doc: Document, _url: string) {
    const count =
      doc.querySelectorAll('user-query, model-response, [data-test-id="user-query"], [data-test-id="model-response"]')
        .length || doc.querySelectorAll('.conversation-container').length * 2;
    return {
      title: extractTitle(doc),
      turnCount: count,
    };
  },

  async extract(doc: Document, url: string): Promise<Conversation> {
    const title = extractTitle(doc);
    const turns = extractTurnsFromDom(doc);
    return buildConversation('gemini', title, url, turns, 'dom');
  },
};
