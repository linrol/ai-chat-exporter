import type { Conversation, MessageRole, MessageTurn } from '../types';
import { domToMarkdown } from './domToMarkdown';
import {
  buildConversation,
  cleanTitle,
  type PlatformAdapter,
} from './types';

const TITLE_SUFFIXES = [/\s*[|\-–—]\s*ChatGPT$/i, /^ChatGPT\s*[|\-–—]\s*/i];

function extractTitle(doc: Document): string {
  // Active nav item in sidebar or page header if available
  const activeNav =
    doc.querySelector('nav a[aria-current="page"]') ||
    doc.querySelector('a[data-active="true"]');
  const candidate = activeNav?.textContent?.trim() || doc.title;
  return cleanTitle(candidate, TITLE_SUFFIXES);
}

function cleanMessageClone(el: Element): Element {
  const clone = el.cloneNode(true) as Element;
  // Remove action toolbars, copy buttons, citation hover tooltips, visually hidden labels
  clone
    .querySelectorAll(
      'button, [data-testid*="action"], [data-testid="copy-turn-action-button"], .sr-only'
    )
    .forEach((n) => n.remove());
  return clone;
}

function extractTurnsFromDom(doc: Document): MessageTurn[] {
  const turns: MessageTurn[] = [];

  // Strategy 1: Standard ChatGPT message-author-role elements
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

      const cleaned = cleanMessageClone(contentEl);
      const markdown =
        role === 'user' && contentEl.classList.contains('whitespace-pre-wrap')
          ? (cleaned.textContent || '').trim()
          : domToMarkdown(cleaned);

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

  // Strategy 2: Fallback to article[data-testid^="conversation-turn-"]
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

    const cleaned = cleanMessageClone(contentEl);
    const markdown = domToMarkdown(cleaned);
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
    const count =
      doc.querySelectorAll('[data-message-author-role="user"], [data-message-author-role="assistant"]')
        .length ||
      doc.querySelectorAll('article[data-testid^="conversation-turn-"]').length;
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
