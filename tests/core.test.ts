import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  chatgptAdapter,
  claudeAdapter,
  extractConversationFromDocument,
  geminiAdapter,
} from '../src/adapters';
import { domToMarkdown } from '../src/adapters/domToMarkdown';
import {
  exportToJson,
  exportToMarkdown,
  exportToObsidianMarkdown,
  exportToPlainText,
  exportToStyledHtml,
} from '../src/exporters';
import {
  activateCreemLicense,
  deactivateCreemLicense,
  validateStoredCreemLicense,
} from '../src/lib/creem';
import {
  createFolder,
  filterSavedChats,
  ProRequiredError,
  saveChat,
} from '../src/lib/storage';

// Lightweight chrome.storage.local mock for unit tests
const memoryStore = new Map<string, unknown>();

beforeEach(() => {
  memoryStore.clear();
  vi.stubGlobal('chrome', {
    storage: {
      local: {
        get: vi.fn(async (key: string) => ({ [key]: memoryStore.get(key) })),
        set: vi.fn(async (obj: Record<string, unknown>) => {
          for (const [k, v] of Object.entries(obj)) {
            memoryStore.set(k, v);
          }
        }),
      },
    },
  });
});

describe('domToMarkdown', () => {
  it('preserves code blocks with language tags, tables, lists, headings, and KaTeX math', () => {
    document.body.innerHTML = `
      <div id="root">
        <h2>Summary</h2>
        <p>Use <strong>TypeScript</strong> with <code>strict: true</code>.</p>
        <pre><div><span>typescript</span><button>Copy code</button></div><code class="language-typescript">const x: number = 42;\nconsole.log(x);</code></pre>
        <table>
          <thead><tr><th>Platform</th><th>Export</th></tr></thead>
          <tbody><tr><td>Claude</td><td>Markdown</td></tr></tbody>
        </table>
        <ul>
          <li>Item one</li>
          <li>Item two</li>
        </ul>
        <p>Inline math: <span class="katex"><annotation encoding="application/x-tex">E = mc^2</annotation></span></p>
        <div class="katex-display"><annotation encoding="application/x-tex">\\int_0^1 x^2 dx = \\frac{1}{3}</annotation></div>
      </div>
    `;

    const md = domToMarkdown(document.getElementById('root')!);
    expect(md).toContain('## Summary');
    expect(md).toContain('Use **TypeScript** with `strict: true`.');
    expect(md).toContain('```typescript\nconst x: number = 42;\nconsole.log(x);\n```');
    expect(md).not.toContain('Copy code');
    expect(md).toContain('| Platform | Export |');
    expect(md).toContain('| --- | --- |');
    expect(md).toContain('| Claude | Markdown |');
    expect(md).toContain('- Item one');
    expect(md).toContain('$E = mc^2$');
    expect(md).toContain('$$\n\\int_0^1 x^2 dx = \\frac{1}{3}\n$$');
  });
});

describe('Platform Adapters', () => {
  it('extracts ChatGPT conversations accurately', async () => {
    document.title = 'Build Chrome Extension | ChatGPT';
    document.body.innerHTML = `
      <main>
        <div data-message-author-role="user" data-message-id="m1">
          <div class="whitespace-pre-wrap">How do I build MV3?</div>
        </div>
        <div data-message-author-role="assistant" data-message-id="m2" data-message-model-slug="gpt-4o">
          <div class="markdown">
            <p>Start with <strong>manifest.json</strong>.</p>
            <pre><code class="language-json">{"manifest_version": 3}</code></pre>
          </div>
        </div>
      </main>
    `;

    expect(chatgptAdapter.matches('https://chatgpt.com/c/12345678')).toBe(true);
    const conv = await extractConversationFromDocument(document, 'https://chatgpt.com/c/12345678');
    expect(conv.platform).toBe('chatgpt');
    expect(conv.turns).toHaveLength(2);
  });

  it('extracts 2026 ChatGPT App Shell DOM ([data-user-message-bubble] & [data-response-body])', async () => {
    document.title = 'ChatGPT';
    document.body.innerHTML = `
      <main>
        <div data-app-shell-page-header="true">Fix Swift CGEvent Copy</div>
        <div data-rail-chat-transcript="true">
          <div data-virtualized-turn="" data-turn-key="turn-1">
            <h4 data-conversation-role="user">你说：</h4>
            <div data-user-message-bubble="true" data-user-message-has-prompt="true">
              <div class="whitespace-pre-wrap">How do I fix simulateCmdC()?</div>
              <button data-markdown-copy="exclude">Copy</button>
            </div>
            <div data-chatgpt-assistant-response="">
              <h4 data-conversation-role="assistant">ChatGPT 说：</h4>
              <div data-response-body="resp-1">
                <div data-markdown-text-style="assistant-message">
                  <div data-markdown-copy="contents">
                    <div data-dil-response="">
                      <p>Use <strong>CGEventSource</strong> with <code>.combinedSessionState</code>.</p>
                      <pre><code>let src = CGEventSource(stateID: .combinedSessionState)</code></pre>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>
    `;

    const quick = chatgptAdapter.getQuickInfo(document, 'https://chatgpt.com/c/6adf4dfd');
    expect(quick.title).toBe('Fix Swift CGEvent Copy');
    expect(quick.turnCount).toBe(2);

    const conv = await extractConversationFromDocument(document, 'https://chatgpt.com/c/6adf4dfd');
    expect(conv.platform).toBe('chatgpt');
    expect(conv.title).toBe('Fix Swift CGEvent Copy');
    expect(conv.turns).toHaveLength(2);
    expect(conv.turns[0].role).toBe('user');
    expect(conv.turns[0].markdown).toContain('How do I fix simulateCmdC()?');
    expect(conv.turns[0].markdown).not.toContain('Copy');
    expect(conv.turns[1].role).toBe('assistant');
    expect(conv.turns[1].markdown).toContain('Use **CGEventSource** with `.combinedSessionState`.');
    expect(conv.turns[1].markdown).toContain('let src = CGEventSource(stateID: .combinedSessionState)');
  });

  it('extracts classic ChatGPT metadata fields', async () => {
    document.title = 'Build Chrome Extension | ChatGPT';
    document.body.innerHTML = `
      <main>
        <div data-message-author-role="user" data-message-id="m1">
          <div class="whitespace-pre-wrap">How do I build MV3?</div>
        </div>
        <div data-message-author-role="assistant" data-message-id="m2" data-message-model-slug="gpt-4o">
          <div class="markdown">
            <p>Start with <strong>manifest.json</strong>.</p>
            <pre><code class="language-json">{"manifest_version": 3}</code></pre>
          </div>
        </div>
      </main>
    `;
    const conv = await extractConversationFromDocument(document, 'https://chatgpt.com/c/12345678');
    expect(conv.title).toBe('Build Chrome Extension');
    expect(conv.id).toBe('chatgpt:12345678');
    expect(conv.turns).toHaveLength(2);
    expect(conv.turns[0].role).toBe('user');
    expect(conv.turns[1].markdown).toContain('```json\n{"manifest_version": 3}\n```');
  });

  it('extracts Claude conversations accurately', async () => {
    document.title = 'SQL Optimization - Claude';
    document.body.innerHTML = `
      <main>
        <div data-testid="user-message"><p>Optimize my query</p></div>
        <div class="font-claude-response">
          <p>Add a composite index:</p>
          <div>sql</div>
          <pre><code>CREATE INDEX idx_users ON users(email);</code></pre>
        </div>
      </main>
    `;

    expect(claudeAdapter.matches('https://claude.ai/chat/abc-def-123')).toBe(true);
    const conv = await claudeAdapter.extract(document, 'https://claude.ai/chat/abc-def-123');
    expect(conv.platform).toBe('claude');
    expect(conv.title).toBe('SQL Optimization');
    expect(conv.turns).toHaveLength(2);
    expect(conv.turns[1].markdown).toContain('```sql\nCREATE INDEX idx_users ON users(email);\n```');
  });

  it('extracts Gemini conversations accurately', async () => {
    document.title = 'Quantum Basics - Google Gemini';
    document.body.innerHTML = `
      <main>
        <user-query><div class="query-text">Explain superposition</div></user-query>
        <model-response>
          <message-content>
            <div class="markdown">
              <p>A qubit can exist in <span class="math-inline" data-math="\\alpha|0\\rangle + \\beta|1\\rangle">ignored</span>.</p>
              <code-block>
                <div class="code-block-decoration"><span>python</span><button>Copy</button></div>
                <pre><code>print("qubit")</code></pre>
              </code-block>
            </div>
          </message-content>
        </model-response>
      </main>
    `;

    expect(geminiAdapter.matches('https://gemini.google.com/app/gem987654')).toBe(true);
    const conv = await geminiAdapter.extract(document, 'https://gemini.google.com/app/gem987654');
    expect(conv.platform).toBe('gemini');
    expect(conv.title).toBe('Quantum Basics');
    expect(conv.turns).toHaveLength(2);
    expect(conv.turns[1].markdown).toContain('$\\alpha|0\\rangle + \\beta|1\\rangle$');
    expect(conv.turns[1].markdown).toContain('```python\nprint("qubit")\n```');
  });
});

describe('Exporters', () => {
  const sampleConversation = {
    id: 'claude:sample123',
    platform: 'claude' as const,
    title: 'Design "System" & <Security>',
    url: 'https://claude.ai/chat/sample123',
    exportedAt: '2026-12-03T12:00:00.000Z',
    turns: [
      { id: 't1', role: 'user' as const, markdown: 'Review `<script>alert(1)</script>`' },
      { id: 't2', role: 'assistant' as const, markdown: 'Always escape HTML.\n\n```ts\nconst ok = true;\n```' },
    ],
    metadata: { turnCount: 2, wordCount: 8, extractionMethod: 'dom' as const },
  };

  it('generates Markdown, Obsidian YAML frontmatter, Text, JSON, and XSS-safe Styled HTML', () => {
    const md = exportToMarkdown(sampleConversation);
    expect(md).toContain('# Design "System" & <Security>');
    expect(md).toContain('## Claude');

    const obs = exportToObsidianMarkdown(sampleConversation, {
      folderName: 'Engineering',
      tags: ['security', 'web'],
    });
    expect(obs).toContain('---\ntitle: "Design \\"System\\" & <Security>"');
    expect(obs).toContain('  - ai-chat\n  - claude\n  - engineering\n  - security\n  - web');

    const txt = exportToPlainText(sampleConversation);
    expect(txt).toContain('[USER]');
    expect(txt).toContain('[CLAUDE]');

    const json = JSON.parse(exportToJson(sampleConversation));
    expect(json.schema).toBe('chatvault/1.0');
    expect(json.turns).toHaveLength(2);

    const html = exportToStyledHtml(sampleConversation);
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });
});

describe('Creem License Client (Cloudflare Worker Proxy)', () => {
  it('unlocks Pro immediately with local dev test key when enabled', async () => {
    const state = await activateCreemLicense('DEV-PRO-TEST-2026', { allowDevTestKey: true });
    expect(state.isPro).toBe(true);
    expect(state.status).toBe('dev');

    await deactivateCreemLicense();
  });

  it('calls POST /activate and POST /validate on the Cloudflare Worker proxy and enforces EXPECTED_PRODUCT_ID', async () => {
    const mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const body = JSON.parse(String(init?.body || '{}'));
      if (url.endsWith('/activate')) {
        expect(url).toBe('https://mac-license.linrol.workers.dev/activate');
        expect(body.key).toBe('CREEM-LIVE-KEY-123');
        expect(typeof body.instance_name).toBe('string');
        return new Response(
          JSON.stringify({
            status: 'active',
            key: body.key,
            product_id: 'prod_chatvault_pro',
            instance: { id: 'inst_001', name: body.instance_name },
          }),
          { status: 200 }
        );
      }
      if (url.endsWith('/validate')) {
        expect(url).toBe('https://mac-license.linrol.workers.dev/validate');
        expect(body).toEqual({ key: 'CREEM-LIVE-KEY-123', instance_id: 'inst_001' });
        return new Response(
          JSON.stringify({
            status: 'active',
            key: body.key,
            product_id: 'prod_chatvault_pro',
          }),
          { status: 200 }
        );
      }
      return new Response('{}', { status: 404 });
    });

    // Rejects mismatched product ID (e.g., SwaprTrans key)
    await expect(
      activateCreemLicense('CREEM-LIVE-KEY-123', {
        expectedProductId: 'prod_other_app',
        fetchImpl: mockFetch as unknown as typeof fetch,
      })
    ).rejects.toThrow(/different product/i);

    // Succeeds when product ID matches
    const activated = await activateCreemLicense('CREEM-LIVE-KEY-123', {
      expectedProductId: 'prod_chatvault_pro',
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    expect(activated.isPro).toBe(true);
    expect(activated.instanceId).toBe('inst_001');

    const validated = await validateStoredCreemLicense(true, {
      expectedProductId: 'prod_chatvault_pro',
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    expect(validated.isPro).toBe(true);
    expect(validated.status).toBe('active');
  });
});

describe('Storage Tier Limits & Local Search', () => {
  it('enforces the 2-folder Free limit and unlocks unlimited folders for Pro', async () => {
    await createFolder('Work', undefined, false);
    await createFolder('Research', undefined, false);
    await expect(createFolder('Third', undefined, false)).rejects.toBeInstanceOf(ProRequiredError);

    const thirdPro = await createFolder('Third', undefined, true);
    expect(thirdPro.name).toBe('Third');
  });

  it('supports full-text local search across saved conversations', async () => {
    const saved = await saveChat(
      {
        id: 'chatgpt:999',
        platform: 'chatgpt',
        title: 'Rust Ownership Guide',
        url: 'https://chatgpt.com/c/999',
        exportedAt: '2026-12-03T12:00:00.000Z',
        turns: [{ id: '1', role: 'assistant', markdown: 'Borrow checker prevents data races.' }],
      },
      { tags: ['rust'], isPro: true }
    );

    const results = filterSavedChats([saved], { query: 'borrow checker' });
    expect(results).toHaveLength(1);
    expect(results[0].id).toBe('chatgpt:999');
  });
});
