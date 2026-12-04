import type { Conversation, MessageRole, MessageTurn } from '../types';
import { domToMarkdown } from './domToMarkdown';
import {
  buildConversation,
  cleanTitle,
  sortNodesInDocumentOrder,
  type PlatformAdapter,
} from './types';

const TITLE_SUFFIXES = [/\s*[|\-–—]\s*ChatGPT$/i, /^ChatGPT\s*[|\-–—]\s*/i];

function extractTitle(doc: Document): string {
  // Active page header (2026 ChatGPT shell) or sidebar active nav item
  const headerTitle =
    doc.querySelector('[data-app-shell-page-header]') ||
    doc.querySelector('nav a[aria-current="page"]') ||
    doc.querySelector('a[data-active="true"]');
  const candidate = headerTitle?.textContent?.trim() || doc.title;
  return cleanTitle(candidate, TITLE_SUFFIXES);
}

function cleanMessageClone(el: Element): Element {
  const clone = el.cloneNode(true) as Element;
  // Remove action toolbars, copy buttons, citation hover tooltips, visually hidden labels,
  // and 2026 ChatGPT explicit non-copy chrome ([data-markdown-copy="exclude"], role headings)
  clone
    .querySelectorAll(
      'button, [data-testid*="action"], [data-testid="copy-turn-action-button"], [data-markdown-copy="exclude"], h4[data-conversation-role], .sr-only'
    )
    .forEach((n) => n.remove());
  return clone;
}

function extractNodeMarkdown(contentEl: Element, role: MessageRole): string {
  const cleaned = cleanMessageClone(contentEl);
  if (
    role === 'user' &&
    contentEl.classList.contains('whitespace-pre-wrap') &&
    !contentEl.querySelector('pre, table, ul, ol')
  ) {
    return (cleaned.textContent || '').trim();
  }
  return domToMarkdown(cleaned);
}

function extractTurnsFromDom(doc: Document): MessageTurn[] {
  const turns: MessageTurn[] = [];

  // Strategy 1: Standard classic ChatGPT message-author-role elements
  const roleNodes = Array.from(doc.querySelectorAll('[data-message-author-role]'));
  if (roleNodes.length > 0) {
    roleNodes.forEach((node, index) => {
      const rawRole = (node.getAttribute('data-message-author-role') || '').toLowerCase();
      if (rawRole !== 'user' && rawRole !== 'assistant') return;

      const role: MessageRole = rawRole;
      const contentEl =
        node.querySelector('.markdown') ||
        node.querySelector('.whitespace-pre-wrap') ||
        node;

      const markdown = extractNodeMarkdown(contentEl, role);
      if (!markdown) return;

      const messageId = node.getAttribute('data-message-id') || `chatgpt-turn-${index + 1}`;
      const modelSlug = node.getAttribute('data-message-model-slug') || undefined;

      turns.push({
        id: messageId,
        role,
        markdown,
        model: modelSlug,
      });
    });

    if (turns.length > 0) return turns;
  }

  // Strategy 2: 2026 ChatGPT App Shell DOM ([data-user-message-bubble="true"] & [data-response-body])
  const userBubbles = Array.from(
    doc.querySelectorAll('[data-user-message-bubble="true"], [data-user-message-has-prompt="true"]')
  );
  const assistantBodies = Array.from(
    doc.querySelectorAll(
      '[data-response-body], [data-markdown-text-style="assistant-message"], [data-chatgpt-assistant-response]'
    )
  );

  // Deduplicate nested matches (e.g. [data-markdown-text-style] inside [data-response-body])
  const dedupeNested = (els: Element[]): Element[] => {
    const kept: Element[] = [];
    for (const el of els) {
      if (kept.some((existing) => existing === el || existing.contains(el))) continue;
      for (let i = kept.length - 1; i >= 0; i--) {
        if (el.contains(kept[i])) kept.splice(i, 1);
      }
      kept.push(el);
    }
    return kept;
  };

  const uniqueUsers = dedupeNested(userBubbles);
  const uniqueAssistants = dedupeNested(assistantBodies);

  if (uniqueUsers.length > 0 || uniqueAssistants.length > 0) {
    const tagged: Array<{ el: Element; role: MessageRole }> = [
      ...uniqueUsers.map((el) => ({ el, role: 'user' as const })),
      ...uniqueAssistants.map((el) => ({ el, role: 'assistant' as const })),
    ];
    const orderedEls = sortNodesInDocumentOrder(tagged.map((t) => t.el));
    const roleMap = new Map(tagged.map((t) => [t.el, t.role]));

    orderedEls.forEach((el, index) => {
      const role = roleMap.get(el) ?? 'assistant';
      const contentEl =
        role === 'user'
          ? el.querySelector('.whitespace-pre-wrap') || el
          : el.querySelector('[data-markdown-copy="contents"]') ||
            el.querySelector('[data-dil-response]') ||
            el.querySelector('.markdown') ||
            el;

      const markdown = extractNodeMarkdown(contentEl, role);
      if (!markdown) return;

      const messageId =
        el.getAttribute('data-response-body') ||
        el.getAttribute('data-dil-message-id') ||
        el.closest('[data-turn-key]')?.getAttribute('data-turn-key') ||
        `chatgpt-2026-turn-${index + 1}`;

      turns.push({
        id: `${messageId}-${role}-${index + 1}`,
        role,
        markdown,
      });
    });

    if (turns.length > 0) return turns;
  }

  // Strategy 3: 2026 ChatGPT search-unit / virtualized-turn fallback
  const searchUnits = Array.from(
    doc.querySelectorAll('[data-chatgpt-search-unit-key], [data-content-search-unit-key]')
  );
  if (searchUnits.length > 0) {
    const uniqueUnits = dedupeNested(searchUnits);
    uniqueUnits.forEach((unit, index) => {
      const key =
        unit.getAttribute('data-chatgpt-search-unit-key') ||
        unit.getAttribute('data-content-search-unit-key') ||
        '';
      const role: MessageRole = key.endsWith(':user')
        ? 'user'
        : key.endsWith(':assistant') || key.endsWith(':assist')
          ? 'assistant'
          : unit.querySelector('h4[data-conversation-role="user"]')
            ? 'user'
            : 'assistant';

      const contentEl =
        role === 'user'
          ? unit.querySelector('.whitespace-pre-wrap') || unit
          : unit.querySelector('[data-response-body], [data-markdown-copy="contents"], .markdown') ||
            unit;

      const markdown = extractNodeMarkdown(contentEl, role);
      if (!markdown) return;

      turns.push({
        id: `chatgpt-unit-${index + 1}`,
        role,
        markdown,
      });
    });

    if (turns.length > 0) return turns;
  }

  // Strategy 4: Fallback to article[data-testid^="conversation-turn-"]
  const articles = Array.from(
    doc.querySelectorAll('article[data-testid^="conversation-turn-"], [data-testid^="conversation-turn-"]')
  );
  articles.forEach((article, index) => {
    const isUser =
      article.getAttribute('data-turn') === 'user' ||
      Boolean(article.querySelector('[data-message-author-role="user"]')) ||
      index % 2 === 0;
    const role: MessageRole = isUser ? 'user' : 'assistant';

    const contentEl =
      article.querySelector('.markdown') ||
      article.querySelector('.whitespace-pre-wrap') ||
      article;

    const markdown = extractNodeMarkdown(contentEl, role);
    if (!markdown) return;

    turns.push({
      id: `chatgpt-article-${index + 1}`,
      role,
      markdown,
    });
  });

  return turns;
}

export const chatgptAdapter: PlatformAdapter = {
  id: 'chatgpt',
  name: 'ChatGPT',

  matches(url: string): boolean {
    try {
      const host = new URL(url).hostname.toLowerCase();
      return host === 'chatgpt.com' || host === 'chat.openai.com';
    } catch {
      return false;
    }
  },

  getQuickInfo(doc: Document, _url: string) {
    const classicCount = doc.querySelectorAll(
      '[data-message-author-role="user"], [data-message-author-role="assistant"]'
    ).length;
    const shell2026Count =
      doc.querySelectorAll('[data-user-message-bubble="true"]').length +
      doc.querySelectorAll('[data-response-body]').length;
    const count =
      classicCount ||
      shell2026Count ||
      doc.querySelectorAll('article[data-testid^="conversation-turn-"]').length ||
      doc.querySelectorAll('[data-virtualized-turn]').length * 2;
    return {
      title: extractTitle(doc),
      turnCount: count,
    };
  },

  async extract(doc: Document, url: string): Promise<Conversation> {
    const title = extractTitle(doc);
    const turns = extractTurnsFromDom(doc);
    return buildConversation('chatgpt', title, url, turns, 'dom');
  },
};
