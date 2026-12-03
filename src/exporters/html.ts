import { PLATFORM_LABELS } from '../config';
import type { Conversation } from '../types';
import { escapeHtml, markdownToHtml } from './markdownToHtml';

export interface HtmlExportOptions {
  includeTimestamps?: boolean;
  includeMetadataHeader?: boolean;
}

export function exportToStyledHtml(
  conversation: Conversation,
  options: HtmlExportOptions = {}
): string {
  const platformMeta = PLATFORM_LABELS[conversation.platform];
  const includeTimestamps = options.includeTimestamps ?? true;
  const includeHeader = options.includeMetadataHeader ?? true;
  const exportedDate = new Date(conversation.exportedAt).toLocaleString();

  const turnsHtml = conversation.turns
    .map((turn, idx) => {
      const isUser = turn.role === 'user';
      const roleTitle = isUser ? 'You' : platformMeta.name;
      const roleClass = isUser ? 'turn-user' : 'turn-assistant';
      const tsHtml =
        includeTimestamps && turn.timestamp
          ? `<span class="turn-time">${escapeHtml(new Date(turn.timestamp).toLocaleString())}</span>`
          : `<span class="turn-index">#${idx + 1}</span>`;
      const bodyHtml = markdownToHtml(turn.markdown);
      return `
      <article class="turn ${roleClass}">
        <header class="turn-header">
          <span class="turn-role">${escapeHtml(roleTitle)}</span>
          ${tsHtml}
        </header>
        <div class="turn-body">${bodyHtml}</div>
      </article>`;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="en" data-theme="light">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(conversation.title)} — ${escapeHtml(platformMeta.name)} Archive</title>
  <style>
    :root {
      --bg: #f8fafc;
      --surface: #ffffff;
      --surface-user: #eef2ff;
      --border: #e2e8f0;
      --text: #0f172a;
      --muted: #64748b;
      --accent: #4f46e5;
      --code-bg: #0f172a;
      --code-fg: #e2e8f0;
      --inline-code-bg: #f1f5f9;
      --inline-code-fg: #be185d;
    }
    [data-theme="dark"] {
      --bg: #0b1120;
      --surface: #111827;
      --surface-user: #1e1b4b;
      --border: #1f2937;
      --text: #f1f5f9;
      --muted: #94a3b8;
      --accent: #818cf8;
      --code-bg: #030712;
      --code-fg: #e2e8f0;
      --inline-code-bg: #1e293b;
      --inline-code-fg: #f472b6;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background: var(--bg);
      color: var(--text);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
      line-height: 1.68;
      font-size: 15px;
    }
    .page {
      max-width: 860px;
      margin: 0 auto;
      padding: 36px 24px 64px;
    }
    .doc-header {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 24px 28px;
      margin-bottom: 28px;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
    }
    .doc-title {
      margin: 0 0 10px;
      font-size: 24px;
      line-height: 1.3;
      letter-spacing: -0.02em;
    }
    .doc-meta {
      display: flex;
      flex-wrap: wrap;
      gap: 10px 14px;
      font-size: 13px;
      color: var(--muted);
      align-items: center;
    }
    .badge {
      display: inline-flex;
      align-items: center;
      padding: 2px 10px;
      border-radius: 999px;
      font-weight: 600;
      font-size: 12px;
      background: ${platformMeta.badgeBg};
      color: ${platformMeta.textColor};
    }
    .doc-meta a { color: var(--accent); text-decoration: none; }
    .doc-meta a:hover { text-decoration: underline; }
    .theme-btn {
      flex-shrink: 0;
      border: 1px solid var(--border);
      background: var(--bg);
      color: var(--text);
      padding: 7px 12px;
      border-radius: 8px;
      cursor: pointer;
      font-size: 12px;
      font-weight: 600;
    }
    .turn {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 20px 24px;
      margin-bottom: 18px;
    }
    .turn-user {
      background: var(--surface-user);
      border-color: rgba(79, 70, 229, 0.22);
    }
    .turn-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 10px;
      font-size: 12px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--muted);
    }
    .turn-user .turn-role { color: var(--accent); }
    .turn-body > :first-child { margin-top: 0; }
    .turn-body > :last-child { margin-bottom: 0; }
    .turn-body h1, .turn-body h2, .turn-body h3, .turn-body h4 {
      margin: 1.2em 0 0.5em;
      line-height: 1.35;
    }
    .turn-body p { margin: 0.7em 0; }
    .turn-body ul, .turn-body ol { padding-left: 1.5em; margin: 0.7em 0; }
    .turn-body li { margin: 0.3em 0; }
    .turn-body blockquote {
      margin: 1em 0;
      padding: 8px 16px;
      border-left: 3px solid var(--accent);
      background: rgba(79, 70, 229, 0.05);
      border-radius: 0 8px 8px 0;
    }
    .turn-body a { color: var(--accent); }
    .cv-inline-code {
      background: var(--inline-code-bg);
      color: var(--inline-code-fg);
      padding: 2px 6px;
      border-radius: 5px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 0.88em;
    }
    .cv-code-block {
      margin: 1em 0;
      border-radius: 10px;
      overflow: hidden;
      background: var(--code-bg);
      color: var(--code-fg);
      border: 1px solid #1e293b;
    }
    .cv-code-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 6px 14px;
      background: #1e293b;
      font-size: 12px;
      color: #94a3b8;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    }
    .cv-copy-btn {
      background: transparent;
      border: 1px solid #334155;
      color: #e2e8f0;
      border-radius: 6px;
      padding: 2px 8px;
      font-size: 11px;
      cursor: pointer;
    }
    .cv-code-block pre {
      margin: 0;
      padding: 14px 16px;
      overflow-x: auto;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 13px;
      line-height: 1.55;
    }
    .cv-table-wrap { overflow-x: auto; margin: 1em 0; }
    table { width: 100%; border-collapse: collapse; font-size: 14px; }
    th, td { border: 1px solid var(--border); padding: 8px 12px; text-align: left; }
    th { background: rgba(148, 163, 184, 0.12); font-weight: 600; }
    .cv-math-inline {
      font-family: "KaTeX_Main", Georgia, Cambria, serif;
      font-style: italic;
      padding: 1px 4px;
      background: rgba(79, 70, 229, 0.08);
      border-radius: 4px;
    }
    .cv-math-block {
      margin: 1em 0;
      padding: 12px 16px;
      background: rgba(79, 70, 229, 0.06);
      border-radius: 8px;
      text-align: center;
      overflow-x: auto;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 13px;
    }
    .doc-footer {
      margin-top: 32px;
      text-align: center;
      font-size: 12px;
      color: var(--muted);
    }
    @media print {
      .theme-btn, .cv-copy-btn { display: none; }
      body { background: #fff; color: #000; }
      .turn { break-inside: avoid; }
    }
  </style>
</head>
<body>
  <main class="page">
    ${
      includeHeader
        ? `<header class="doc-header">
      <div>
        <h1 class="doc-title">${escapeHtml(conversation.title)}</h1>
        <div class="doc-meta">
          <span class="badge">${escapeHtml(platformMeta.name)}</span>
          <span>${conversation.turns.length} messages</span>
          <span>Exported ${escapeHtml(exportedDate)}</span>
          <a href="${escapeHtml(conversation.url)}" target="_blank" rel="noopener noreferrer">Open original chat ↗</a>
        </div>
      </div>
      <button type="button" class="theme-btn" id="themeToggle">Toggle Theme</button>
    </header>`
        : ''
    }
    ${turnsHtml}
    <footer class="doc-footer">
      Archived locally with ChatVault — 100% private offline HTML export.
    </footer>
  </main>
  <script>
    (function () {
      var btn = document.getElementById('themeToggle');
      if (btn) {
        btn.addEventListener('click', function () {
          var root = document.documentElement;
          root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
        });
      }
      document.querySelectorAll('[data-copy-code]').forEach(function (copyBtn) {
        copyBtn.addEventListener('click', function () {
          var code = copyBtn.closest('.cv-code-block').querySelector('code');
          if (!code || !navigator.clipboard) return;
          navigator.clipboard.writeText(code.textContent || '').then(function () {
            var old = copyBtn.textContent;
            copyBtn.textContent = 'Copied!';
            setTimeout(function () { copyBtn.textContent = old; }, 1500);
          });
        });
      });
    })();
  </script>
</body>
</html>
`;
}
