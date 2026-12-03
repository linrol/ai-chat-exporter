import type { Conversation, MessageRole, MessageTurn } from '../types';
import { domToMarkdown } from './domToMarkdown';
import {
  buildConversation,
  cleanTitle,
  sortNodesInDocumentOrder,
  type PlatformAdapter,
} from './types';

const TITLE_SUFFIXES = [/\s*[|\-–—]\s*Claude$/i, /^Claude\s*[|\-–—]\s*/i];

function extractTitle(doc: Document): string {
  const headerTitle =
    doc.querySelector('[data-testid="chat-title-button"]') ||
    doc.querySelector('header button[data-testid*="title"]') ||
    doc.querySelector('button[aria-label="Rename chat"]');
  const candidate = headerTitle?.textContent?.trim() || doc.title;
  return cleanTitle(candidate, TITLE_SUFFIXES);
}

function cleanClaudeElement(el: Element): Element {
  const clone = el.cloneNode(true) as Element;

  // Strip action bars, copy buttons, feedback controls, and standalone code header bars
  // (domToMarkdown already reads language tags from code classes or previous sibling headers)
  clone
    .querySelectorAll(
      'button, [data-testid="action-bar-copy"], [data-testid="action-bar-retry"], .sr-only'
    )
    .forEach((n) => n.remove());

  // Claude sometimes renders a language header div right above <pre>; tag the <pre> with data-language
  // and remove the header bar so the language name doesn't appear as stray prose.
  clone.querySelectorAll('pre').forEach((pre) => {
    const prev = pre.previousElementSibling;
    if (prev && prev.tagName === 'DIV') {
      const label = (prev.textContent || '').trim();
      if (label && label.length <= 24 && /^[a-z0-9_+#.-]+$/i.test(label)) {
        if (!pre.getAttribute('data-language')) {
          pre.setAttribute('data-language', label.toLowerCase());
        }
        prev.remove();
      }
    }
  });

  return clone;
}

function extractTurnsFromDom(doc: Document): MessageTurn[] {
  const turns: MessageTurn[] = [];

  // Strategy 1: Collect user and assistant message nodes and sort in exact document order
  const userNodes = Array.from(doc.querySelectorAll('[data-testid="user-message"]'));
  const assistantSelectors = [
    '.font-claude-message',
    '.font-claude-response',
    '[data-testid="assistant-message"]',
    '[data-is-streaming] .standard-markdown',
    '[data-is-streaming] .progressive-markdown',
  ];

  const assistantSet = new Set<Element>();
  for (const sel of assistantSelectors) {
    doc.querySelectorAll(sel).forEach((el) => {
      // Avoid nested duplicates (e.g., .standard-markdown inside .font-claude-response)
      let hasSelectedAncestor = false;
      for (const existing of assistantSet) {
        if (existing.contains(el)) {
          hasSelectedAncestor = true;
          break;
        }
        if (el.contains(existing)) {
          assistantSet.delete(existing);
        }
      }
      if (!hasSelectedAncestor) {
        assistantSet.add(el);
      }
    });
  }

  const tagged: Array<{ el: Element; role: MessageRole }> = [
    ...userNodes.map((el) => ({ el, role: 'user' as const })),
    ...Array.from(assistantSet).map((el) => ({ el, role: 'assistant' as const })),
  ];

  if (tagged.length > 0) {
    const orderedEls = sortNodesInDocumentOrder(tagged.map((t) => t.el));
    const roleMap = new Map(tagged.map((t) => [t.el, t.role]));

    orderedEls.forEach((el, index) => {
      const role = roleMap.get(el) ?? 'assistant';
      const cleaned = cleanClaudeElement(el);
      const markdown = domToMarkdown(cleaned);
      if (!markdown) return;

      turns.push({
        id: `claude-turn-${index + 1}`,
        role,
        markdown,
      });
    });

    if (turns.length > 0) return turns;
  }

  // Strategy 2: Fallback to [data-test-render-count] turn wrappers
  const renderBlocks = Array.from(doc.querySelectorAll('[data-test-render-count]'));
  renderBlocks.forEach((block, index) => {
    const isUser =
      Boolean(block.querySelector('[data-testid="user-message"]')) || index % 2 === 0;
    const cleaned = cleanClaudeElement(block);
    const markdown = domToMarkdown(cleaned);
    if (!markdown) return;

    turns.push({
      id: `claude-block-${index + 1}`,
      role: isUser ? 'user' : 'assistant',
      markdown,
    });
  });

  return turns;
}

export const claudeAdapter: PlatformAdapter = {
  id: 'claude',
  name: 'Claude',

  matches(url: string): boolean {
    try {
      const host = new URL(url).hostname.toLowerCase();
      return host === 'claude.ai' || host.endsWith('.claude.ai');
    } catch {
      return false;
    }
  },

  getQuickInfo(doc: Document, _url: string) {
    const userCount = doc.querySelectorAll('[data-testid="user-message"]').length;
    const assistantCount = doc.querySelectorAll(
      '.font-claude-message, .font-claude-response, [data-testid="assistant-message"]'
    ).length;
    const count =
      userCount + assistantCount || doc.querySelectorAll('[data-test-render-count]').length;
    return {
      title: extractTitle(doc),
      turnCount: count,
    };
  },

  async extract(doc: Document, url: string): Promise<Conversation> {
    const title = extractTitle(doc);
    const turns = extractTurnsFromDom(doc);
    return buildConversation('claude', title, url, turns, 'dom');
  },
};
