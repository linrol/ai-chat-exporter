/**
 * Lightweight, XSS-safe GitHub-Flavored Markdown -> HTML renderer
 * used for both Self-contained Styled HTML exports and the Print-ready PDF view.
 * Zero external dependencies.
 */

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeUrl(url: string): string {
  const trimmed = url.trim();
  if (/^(https?:|mailto:|#)/i.test(trimmed)) {
    return escapeHtml(trimmed);
  }
  return '#';
}

function renderInline(text: string): string {
  // Protect inline code & inline math first
  const tokens: string[] = [];
  const stash = (html: string) => {
    const key = `\u0000TOK${tokens.length}\u0000`;
    tokens.push(html);
    return key;
  };

  let out = escapeHtml(text);

  // Inline code (`...`)
  out = out.replace(/`([^`]+)`/g, (_m, code: string) => stash(`<code class="cv-inline-code">${code}</code>`));

  // Inline LaTeX ($...$) — avoid currency like $50 by requiring non-space edges
  out = out.replace(/(?<!\$)\$(?!\s)([^$\n]+?)(?<!\s)\$(?!\$)/g, (_m, tex: string) =>
    stash(`<span class="cv-math-inline" title="LaTeX">${tex}</span>`)
  );

  // Images
  out = out.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_m, alt: string, url: string) =>
    stash(`<img class="cv-img" src="${sanitizeUrl(url)}" alt="${alt}" loading="lazy" />`)
  );

  // Links
  out = out.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_m, label: string, url: string) =>
    stash(`<a href="${sanitizeUrl(url)}" target="_blank" rel="noopener noreferrer">${label}</a>`)
  );

  // Bold, italic, strikethrough
  out = out.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/__(.+?)__/g, '<strong>$1</strong>');
  out = out.replace(/~~(.+?)~~/g, '<del>$1</del>');
  out = out.replace(/(?<!\*)\*(?!\s)(.+?)(?<!\s)\*(?!\*)/g, '<em>$1</em>');

  // Restore tokens
  out = out.replace(/\u0000TOK(\d+)\u0000/g, (_m, idx: string) => tokens[Number(idx)] ?? '');
  return out;
}

function isTableSeparator(line: string): boolean {
  return /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?$/.test(line.trim());
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split(/(?<!\\)\|/).map((cell) => cell.replace(/\\\|/g, '|').trim());
}

export function markdownToHtml(markdown: string): string {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const html: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Blank line
    if (!line.trim()) {
      i++;
      continue;
    }

    // Fenced code block
    const fenceMatch = line.match(/^(`{3,4})([a-z0-9_+#.-]*)\s*$/i);
    if (fenceMatch) {
      const fence = fenceMatch[1];
      const lang = fenceMatch[2] || 'text';
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].startsWith(fence)) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++; // skip closing fence
      const escapedCode = escapeHtml(codeLines.join('\n'));
      html.push(
        `<div class="cv-code-block">` +
          `<div class="cv-code-header"><span class="cv-code-lang">${escapeHtml(lang)}</span>` +
          `<button type="button" class="cv-copy-btn" data-copy-code>Copy</button></div>` +
          `<pre><code class="language-${escapeHtml(lang)}">${escapedCode}</code></pre>` +
        `</div>`
      );
      continue;
    }

    // Display math block ($$ ... $$)
    if (line.trim().startsWith('$$')) {
      const mathLines: string[] = [];
      const sameLine = line.trim().match(/^\$\$(.+)\$\$$/);
      if (sameLine) {
        mathLines.push(sameLine[1].trim());
        i++;
      } else {
        i++;
        while (i < lines.length && !lines[i].trim().startsWith('$$')) {
          mathLines.push(lines[i]);
          i++;
        }
        if (i < lines.length) i++;
      }
      html.push(`<div class="cv-math-block"><code>${escapeHtml(mathLines.join('\n'))}</code></div>`);
      continue;
    }

    // Headings
    const headingMatch = line.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      html.push(`<h${level}>${renderInline(headingMatch[2].trim())}</h${level}>`);
      i++;
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line.trim())) {
      html.push('<hr />');
      i++;
      continue;
    }

    // GFM Table
    if (line.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = splitTableRow(line);
      i += 2;
      const bodyRows: string[][] = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim() !== '') {
        bodyRows.push(splitTableRow(lines[i]));
        i++;
      }
      const thead = `<thead><tr>${headers.map((h) => `<th>${renderInline(h)}</th>`).join('')}</tr></thead>`;
      const tbody = `<tbody>${bodyRows
        .map((row) => `<tr>${row.map((cell) => `<td>${renderInline(cell)}</td>`).join('')}</tr>`)
        .join('')}</tbody>`;
      html.push(`<div class="cv-table-wrap"><table>${thead}${tbody}</table></div>`);
      continue;
    }

    // Blockquote
    if (line.trimStart().startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trimStart().startsWith('>')) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ''));
        i++;
      }
      html.push(`<blockquote>${markdownToHtml(quoteLines.join('\n'))}</blockquote>`);
      continue;
    }

    // Unordered list
    if (/^\s*[-*+]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*+]\s+/, ''));
        i++;
      }
      html.push(`<ul>${items.map((it) => `<li>${renderInline(it)}</li>`).join('')}</ul>`);
      continue;
    }

    // Ordered list
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, ''));
        i++;
      }
      html.push(`<ol>${items.map((it) => `<li>${renderInline(it)}</li>`).join('')}</ol>`);
      continue;
    }

    // Paragraph
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(`{3,4}|#{1,6}\s|>|\$\$|\s*[-*+]\s+|\s*\d+\.\s+)/.test(lines[i]) &&
      !(lines[i].includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
    ) {
      paraLines.push(lines[i]);
      i++;
    }
    html.push(`<p>${paraLines.map((l) => renderInline(l)).join('<br />')}</p>`);
  }

  return html.join('\n');
}
