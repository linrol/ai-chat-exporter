import type { Conversation, ExportFormat, PrintPayload } from '../types';
import { exportToStyledHtml } from './html';
import { exportToJson } from './json';
import { exportToMarkdown, exportToObsidianMarkdown } from './markdown';
import { exportToPlainText } from './text';

export interface ExportExecutionOptions {
  includeTimestamps?: boolean;
  includeMetadataHeader?: boolean;
  tags?: string[];
  folderName?: string | null;
}

export function buildExportFilename(conversation: Conversation, extension: string): string {
  const safeTitle = conversation.title
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);

  const dateStamp = conversation.exportedAt.slice(0, 10);
  const base = safeTitle || `${conversation.platform}-chat`;
  return `${base}-${dateStamp}.${extension}`;
}

export function downloadTextFile(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 500);
}

export async function copyTextToClipboard(text: string): Promise<void> {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.select();
  document.execCommand('copy');
  textarea.remove();
}

export async function executeExport(
  conversation: Conversation,
  format: ExportFormat,
  options: ExportExecutionOptions = {}
): Promise<{ message: string }> {
  switch (format) {
    case 'markdown': {
      const md = exportToMarkdown(conversation, options);
      downloadTextFile(md, buildExportFilename(conversation, 'md'), 'text/markdown;charset=utf-8');
      return { message: 'Downloaded Markdown (.md)' };
    }
    case 'copy-markdown': {
      const md = exportToMarkdown(conversation, options);
      await copyTextToClipboard(md);
      return { message: 'Copied Markdown to clipboard' };
    }
    case 'text': {
      const txt = exportToPlainText(conversation);
      downloadTextFile(txt, buildExportFilename(conversation, 'txt'), 'text/plain;charset=utf-8');
      return { message: 'Downloaded Plain Text (.txt)' };
    }
    case 'json': {
      const json = exportToJson(conversation);
      downloadTextFile(
        json,
        buildExportFilename(conversation, 'json'),
        'application/json;charset=utf-8'
      );
      return { message: 'Downloaded JSON (.json)' };
    }
    case 'obsidian': {
      const obsidian = exportToObsidianMarkdown(conversation, options);
      downloadTextFile(
        obsidian,
        buildExportFilename(conversation, 'md'),
        'text/markdown;charset=utf-8'
      );
      return { message: 'Downloaded Obsidian Note (.md)' };
    }
    case 'html': {
      const html = exportToStyledHtml(conversation, options);
      downloadTextFile(
        html,
        buildExportFilename(conversation, 'html'),
        'text/html;charset=utf-8'
      );
      return { message: 'Downloaded Styled HTML (.html)' };
    }
    case 'pdf': {
      const payload: PrintPayload = {
        conversation,
        options: {
          includeTimestamps: options.includeTimestamps ?? false,
          includeHeader: options.includeMetadataHeader ?? true,
          includeFooter: true,
          theme: 'light',
        },
        createdAt: new Date().toISOString(),
      };
      await chrome.runtime.sendMessage({ type: 'OPEN_PRINT_VIEW', payload });
      return { message: 'Opened Print-to-PDF view' };
    }
    default:
      throw new Error(`Unsupported export format: ${String(format)}`);
  }
}

export {
  exportToMarkdown,
  exportToObsidianMarkdown,
  exportToPlainText,
  exportToJson,
  exportToStyledHtml,
};
