import { PLATFORM_LABELS } from '../config';
import { escapeHtml, markdownToHtml } from '../exporters/markdownToHtml';
import { getPrintPayload } from '../lib/storage';
import type { PrintPayload } from '../types';

const sheetEl = document.getElementById('sheet') as HTMLElement;
const optHeader = document.getElementById('optHeader') as HTMLInputElement;
const optFooter = document.getElementById('optFooter') as HTMLInputElement;
const optTimestamps = document.getElementById('optTimestamps') as HTMLInputElement;
const optTheme = document.getElementById('optTheme') as HTMLSelectElement;
const optSize = document.getElementById('optSize') as HTMLSelectElement;
const printBtn = document.getElementById('printBtn') as HTMLButtonElement;

function renderPayload(payload: PrintPayload): void {
  const { conversation, options } = payload;
  const platformMeta = PLATFORM_LABELS[conversation.platform];
  document.title = `${conversation.title} — ChatVault PDF`;

  optHeader.checked = options.includeHeader;
  optFooter.checked = options.includeFooter;
  optTimestamps.checked = options.includeTimestamps;
  optTheme.value = options.theme;
  document.body.dataset.theme = options.theme;

  const exportedDate = new Date(conversation.exportedAt).toLocaleString();

  const turnsHtml = conversation.turns
    .map((turn, idx) => {
      const isUser = turn.role === 'user';
      const roleLabel = isUser ? 'You' : platformMeta.name;
      const metaText = turn.timestamp
        ? `#${idx + 1} · ${new Date(turn.timestamp).toLocaleString()}`
        : `Turn #${idx + 1}`;
      return `
        <article class="turn ${isUser ? 'turn-user' : 'turn-assistant'}">
          <header class="turn-header">
            <span class="turn-role">${escapeHtml(roleLabel)}</span>
            <span class="turn-meta ${options.includeTimestamps ? '' : 'hidden'}">${escapeHtml(metaText)}</span>
          </header>
          <div class="turn-body">${markdownToHtml(turn.markdown)}</div>
        </article>
      `;
    })
    .join('\n');

  sheetEl.innerHTML = `
    <header class="doc-header ${options.includeHeader ? '' : 'hidden'}" id="docHeader">
      <h1 class="doc-title">${escapeHtml(conversation.title)}</h1>
      <div class="doc-meta">
        <span class="platform-badge" style="background:${platformMeta.badgeBg};color:${platformMeta.textColor};">
          ${escapeHtml(platformMeta.name)}
        </span>
        <span>${conversation.turns.length} messages</span>
        <span>${conversation.metadata?.wordCount ?? 0} words</span>
        <span>Exported ${escapeHtml(exportedDate)}</span>
        <a href="${escapeHtml(conversation.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(conversation.url)}</a>
      </div>
    </header>
    <section class="turns">${turnsHtml}</section>
    <footer class="doc-footer ${options.includeFooter ? '' : 'hidden'}" id="docFooter">
      <span>Generated locally with ChatVault</span>
      <span>${escapeHtml(exportedDate)}</span>
    </footer>
  `;
}

function bindControls(): void {
  optHeader.addEventListener('change', () => {
    document.getElementById('docHeader')?.classList.toggle('hidden', !optHeader.checked);
  });
  optFooter.addEventListener('change', () => {
    document.getElementById('docFooter')?.classList.toggle('hidden', !optFooter.checked);
  });
  optTimestamps.addEventListener('change', () => {
    document.querySelectorAll('.turn-meta').forEach((el) => {
      el.classList.toggle('hidden', !optTimestamps.checked);
    });
  });
  optTheme.addEventListener('change', () => {
    document.body.dataset.theme = optTheme.value;
  });
  optSize.addEventListener('change', () => {
    document.documentElement.style.setProperty('--font-size', optSize.value);
  });
  printBtn.addEventListener('click', () => {
    window.print();
  });
}

async function init(): Promise<void> {
  bindControls();
  const payload = await getPrintPayload();
  if (!payload) {
    sheetEl.innerHTML = `<div class="loading">No conversation queued for PDF print. Open ChatGPT, Claude, or Gemini and export to PDF from ChatVault.</div>`;
    return;
  }
  renderPayload(payload);
  // Give the browser a moment to lay out styles before opening the print dialog
  setTimeout(() => {
    window.print();
  }, 350);
}

void init();
