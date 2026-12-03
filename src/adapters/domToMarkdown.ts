/**
 * Resilient HTML DOM -> GitHub-Flavored Markdown converter tailored for
 * ChatGPT, Claude, and Gemini message containers.
 *
 * Preserves:
 * - Fenced code blocks with language tags (strips Copy/Edit UI chrome)
 * - GFM tables
 * - Headings (h1-h6), blockquotes, horizontal rules
 * - Nested unordered & ordered lists
 * - Bold, italic, strikethrough, inline code, links, images
 * - KaTeX / MathJax / Gemini LaTeX inline ($...$) and block ($$...$$) math
 */

const IGNORED_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'SVG',
  'PATH',
  'BUTTON',
  'TEXTAREA',
  'INPUT',
  'SELECT',
  'IFRAME',
  'TEMPLATE',
]);

const KNOWN_LANGUAGE_RE = /^[a-z0-9_+#.-]{1,24}$/i;

function normalizeLanguage(raw: string | null | undefined): string {
  if (!raw) return '';
  let lang = raw.trim().toLowerCase();
  lang = lang.replace(/^(language-|lang-|hljs\s+language-|brush:)/i, '').trim();
  lang = lang.split(/\s+/)[0] || '';
  if (!lang || lang === 'plaintext' || lang === 'copy' || lang === 'code' || lang === 'copy code') {
    return '';
  }
  return KNOWN_LANGUAGE_RE.test(lang) ? lang : '';
}

function detectCodeLanguage(container: Element, codeEl: Element | null): string {
  // 1. Check data attributes on code or container
  const dataLang =
    codeEl?.getAttribute('data-language') ||
    codeEl?.getAttribute('data-lang') ||
    container.getAttribute('data-language') ||
    container.getAttribute('data-lang');
  if (dataLang) {
    const normalized = normalizeLanguage(dataLang);
    if (normalized) return normalized;
  }

  // 2. Check className on <code> and <pre>
  for (const el of [codeEl, container]) {
    if (!el) continue;
    const classes = (el.getAttribute('class') || '').split(/\s+/);
    for (const cls of classes) {
      if (/^(language-|lang-)/i.test(cls)) {
        const normalized = normalizeLanguage(cls);
        if (normalized) return normalized;
      }
    }
  }

  // 3. Look for a header label inside <pre> or Gemini <code-block> (e.g., ChatGPT / Claude / Gemini header bar)
  const headerCandidate =
    container.querySelector('.code-block-decoration span') ||
    container.querySelector('[class*="code-header"] span') ||
    container.querySelector('div > span:first-child') ||
    container.querySelector('div:first-child');

  if (headerCandidate && headerCandidate !== codeEl && !headerCandidate.contains(codeEl)) {
    const text = (headerCandidate.textContent || '').trim().split('\n')[0]?.trim() || '';
    const cleaned = text.replace(/copy\s*code/i, '').trim();
    if (cleaned.length > 0 && cleaned.length <= 20) {
      const normalized = normalizeLanguage(cleaned);
      if (normalized) return normalized;
    }
  }

  // 4. Check previous sibling header (Claude sometimes places language header just before <pre>)
  const prev = container.previousElementSibling;
  if (prev && prev.tagName !== 'P' && prev.tagName !== 'PRE') {
    const text = (prev.textContent || '').trim().split('\n')[0]?.trim() || '';
    const cleaned = text.replace(/copy\s*code/i, '').trim();
    if (cleaned.length > 0 && cleaned.length <= 20) {
      const normalized = normalizeLanguage(cleaned);
      if (normalized) return normalized;
    }
  }

  return '';
}

function extractCodeBlock(container: Element): string {
  const codeEl = container.querySelector('code') || container.querySelector('pre');
  const lang = detectCodeLanguage(container, codeEl);
  let code = '';

  if (codeEl) {
    code = codeEl.textContent || '';
  } else {
    // Clone and remove buttons/header chrome
    const clone = container.cloneNode(true) as Element;
    clone.querySelectorAll('button, .code-block-decoration').forEach((n) => n.remove());
    code = clone.textContent || '';
  }

  code = code.replace(/\r\n/g, '\n').replace(/\n+$/, '');
  // Use 4 backticks if code contains triple backticks
  const fence = code.includes('```') ? '````' : '```';
  return `\n\n${fence}${lang}\n${code}\n${fence}\n\n`;
}

function extractLatexFromElement(el: Element): { tex: string; display: boolean } | null {
  // 1. Gemini / custom data-math attribute
  const dataMath = el.getAttribute('data-math') || el.getAttribute('data-latex');
  if (dataMath && dataMath.trim()) {
    const isDisplay =
      el.classList.contains('math-block') ||
      el.classList.contains('katex-display') ||
      el.getAttribute('display') === 'true' ||
      el.tagName === 'DIV';
    return { tex: dataMath.trim(), display: isDisplay };
  }

  // 2. KaTeX display / inline containers
  if (el.classList.contains('katex-display') || el.classList.contains('katex')) {
    const annotation = el.querySelector('annotation[encoding="application/x-tex"]');
    if (annotation?.textContent?.trim()) {
      const isDisplay =
        el.classList.contains('katex-display') ||
        Boolean(el.closest('.katex-display')) ||
        el.tagName === 'DIV';
      return { tex: annotation.textContent.trim(), display: isDisplay };
    }
  }

  // 3. MathJax
  if (el.tagName === 'MJX-CONTAINER') {
    const texScript = el.querySelector('script[type^="math/tex"]');
    const aria = el.getAttribute('aria-label');
    const tex = texScript?.textContent?.trim() || aria?.trim();
    if (tex) {
      const isDisplay = el.getAttribute('display') === 'true' || el.hasAttribute('jax');
      return { tex, display: isDisplay };
    }
  }

  // 4. Gemini .math-block / .math-inline wrapping KaTeX
  if (el.classList.contains('math-block') || el.classList.contains('math-inline')) {
    const annotation = el.querySelector('annotation[encoding="application/x-tex"]');
    if (annotation?.textContent?.trim()) {
      return {
        tex: annotation.textContent.trim(),
        display: el.classList.contains('math-block'),
      };
    }
  }

  return null;
}

function escapeTableCell(text: string): string {
  return text
    .replace(/\r?\n+/g, ' ')
    .replace(/\|/g, '\\|')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTable(table: Element): string {
  const rows: string[][] = [];
  const trElements = Array.from(table.querySelectorAll('tr'));

  for (const tr of trElements) {
    const cells = Array.from(tr.children).filter(
      (c) => c.tagName === 'TH' || c.tagName === 'TD'
    );
    if (cells.length === 0) continue;
    rows.push(cells.map((cell) => escapeTableCell(convertChildren(cell, { inTable: true }))));
  }

  if (rows.length === 0) return '';

  const colCount = Math.max(...rows.map((r) => r.length));
  const normalizeRow = (r: string[]) => {
    const padded = [...r];
    while (padded.length < colCount) padded.push('');
    return `| ${padded.join(' | ')} |`;
  };

  const header = normalizeRow(rows[0]);
  const separator = `| ${Array(colCount).fill('---').join(' | ')} |`;
  const body = rows.slice(1).map(normalizeRow);

  return `\n\n${[header, separator, ...body].join('\n')}\n\n`;
}

interface ConvertContext {
  listDepth?: number;
  inTable?: boolean;
}

function convertList(listEl: Element, ordered: boolean, depth: number): string {
  const items = Array.from(listEl.children).filter((c) => c.tagName === 'LI');
  if (items.length === 0) return '';

  const startAttr = ordered ? parseInt(listEl.getAttribute('start') || '1', 10) : 1;
  const startNum = Number.isFinite(startAttr) ? startAttr : 1;
  const indent = '  '.repeat(depth);
  const lines: string[] = [];

  items.forEach((li, index) => {
    const marker = ordered ? `${startNum + index}. ` : '- ';
    const content = convertChildren(li, { listDepth: depth + 1 }).trim();
    if (!content) return;

    const splitLines = content.split('\n');
    const firstLine = `${indent}${marker}${splitLines[0]}`;
    const rest = splitLines.slice(1).map((line) => {
      if (!line.trim()) return '';
      // Already indented nested list stays aligned; continuation paragraphs get indented
      return line.startsWith('  '.repeat(depth + 1)) ? line : `${indent}  ${line}`;
    });
    lines.push([firstLine, ...rest].join('\n'));
  });

  const result = lines.join('\n');
  return depth === 0 ? `\n\n${result}\n\n` : `\n${result}`;
}

function convertNode(node: Node, ctx: ConvertContext): string {
  if (node.nodeType === Node.TEXT_NODE) {
    const raw = node.textContent || '';
    if (!raw) return '';
    // Collapse HTML source whitespace outside <pre>
    return raw.replace(/\s+/g, ' ');
  }

  if (node.nodeType !== Node.ELEMENT_NODE) return '';

  const el = node as Element;
  const tag = el.tagName.toUpperCase();

  if (IGNORED_TAGS.has(tag)) return '';

  // Skip explicit UI chrome / sr-only / hidden buttons
  if (
    el.classList.contains('sr-only') ||
    el.getAttribute('role') === 'toolbar' ||
    el.getAttribute('data-testid') === 'copy-turn-action-button'
  ) {
    return '';
  }

  // Check LaTeX / Math containers BEFORE generic div/span traversal
  const math = extractLatexFromElement(el);
  if (math) {
    if (math.display) {
      return `\n\n$$\n${math.tex}\n$$\n\n`;
    }
    return `$${math.tex}$`;
  }

  // Skip aria-hidden elements (e.g., decorative icons) now that KaTeX has been handled
  if (el.getAttribute('aria-hidden') === 'true') {
    return '';
  }

  // Gemini <code-block> custom element
  if (tag === 'CODE-BLOCK') {
    return extractCodeBlock(el);
  }

  // Code block <pre>
  if (tag === 'PRE') {
    return extractCodeBlock(el);
  }

  // Inline <code>
  if (tag === 'CODE') {
    const text = (el.textContent || '').replace(/\r?\n/g, ' ');
    if (!text) return '';
    if (text.includes('`')) {
      return `\`\` ${text} \`\``;
    }
    return `\`${text}\``;
  }

  // Headings
  if (/^H[1-6]$/.test(tag)) {
    const level = parseInt(tag[1], 10);
    const text = convertChildren(el, ctx).trim();
    if (!text) return '';
    return `\n\n${'#'.repeat(level)} ${text}\n\n`;
  }

  // Tables
  if (tag === 'TABLE') {
    return extractTable(el);
  }

  // Lists
  if (tag === 'UL') {
    return convertList(el, false, ctx.listDepth ?? 0);
  }
  if (tag === 'OL') {
    return convertList(el, true, ctx.listDepth ?? 0);
  }

  // Blockquotes
  if (tag === 'BLOCKQUOTE') {
    const inner = convertChildren(el, ctx).trim();
    if (!inner) return '';
    const quoted = inner
      .split('\n')
      .map((line) => (line.trim() ? `> ${line}` : '>'))
      .join('\n');
    return `\n\n${quoted}\n\n`;
  }

  // Horizontal rule
  if (tag === 'HR') {
    return '\n\n---\n\n';
  }

  // Line break
  if (tag === 'BR') {
    return ctx.inTable ? ' ' : '\n';
  }

  // Inline emphasis
  if (tag === 'STRONG' || tag === 'B') {
    const text = convertChildren(el, ctx).trim();
    return text ? `**${text}**` : '';
  }
  if (tag === 'EM' || tag === 'I') {
    const text = convertChildren(el, ctx).trim();
    return text ? `*${text}*` : '';
  }
  if (tag === 'DEL' || tag === 'S' || tag === 'STRIKE') {
    const text = convertChildren(el, ctx).trim();
    return text ? `~~${text}~~` : '';
  }

  // Links
  if (tag === 'A') {
    const href = el.getAttribute('href')?.trim() || '';
    const label = convertChildren(el, ctx).trim();
    if (!label) return '';
    if (!href || href.startsWith('javascript:')) return label;
    if (label === href) return href;
    return `[${label}](${href})`;
  }

  // Images
  if (tag === 'IMG') {
    const src = el.getAttribute('src')?.trim() || '';
    const alt = (el.getAttribute('alt') || 'image').trim();
    if (!src || src.startsWith('data:image/svg+xml')) return '';
    return `![${alt}](${src})`;
  }

  // Paragraphs
  if (tag === 'P') {
    const text = convertChildren(el, ctx).trim();
    if (!text) return '';
    return ctx.inTable ? text : `\n\n${text}\n\n`;
  }

  // Block containers
  if (tag === 'DIV' || tag === 'SECTION' || tag === 'ARTICLE' || tag === 'MAIN') {
    // Check if this div is a wrapper specifically around a code block header (e.g. Claude's code block wrapper)
    const inner = convertChildren(el, ctx);
    if (!inner.trim()) return '';
    return ctx.inTable ? inner : `\n${inner}\n`;
  }

  // Default inline traversal
  return convertChildren(el, ctx);
}

function convertChildren(parent: Element, ctx: ConvertContext): string {
  let out = '';
  for (const child of Array.from(parent.childNodes)) {
    out += convertNode(child, ctx);
  }
  return out;
}

/**
 * Converts an HTML DOM element into clean, normalized GitHub-Flavored Markdown.
 */
export function domToMarkdown(root: Element): string {
  const raw = convertChildren(root, { listDepth: 0, inTable: false });

  // Clean up excessive blank lines while preserving fenced code blocks intact
  const segments = raw.split(/(```[\s\S]*?```|````[\s\S]*?````)/g);
  const cleaned = segments
    .map((seg, idx) => {
      // Odd indices are fenced code blocks — preserve exact inner formatting
      if (idx % 2 === 1) return seg;
      return seg
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n');
    })
    .join('');

  return cleaned.trim();
}
