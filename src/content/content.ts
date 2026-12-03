import { extractConversationFromDocument, getAdapterForUrl } from '../adapters';
import { STORAGE_KEYS } from '../lib/storage';
import type { ExtractionResponse, PageInfoResponse, RuntimeMessage } from '../types';
import { FloatingExportWidget } from './widget';

const widget = new FloatingExportWidget();

function initWidget(): void {
  const adapter = getAdapterForUrl(window.location.href);
  if (!adapter) return;
  void widget.mount();
}

// Mount when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initWidget, { once: true });
} else {
  initWidget();
}

// Re-sync widget state when license or preferences change in chrome.storage.local
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== 'local') return;
  if (changes[STORAGE_KEYS.LICENSE] || changes[STORAGE_KEYS.PREFERENCES]) {
    void widget.refreshState();
  }
});

// Handle messages from the Popup UI
chrome.runtime.onMessage.addListener((message: RuntimeMessage, _sender, sendResponse) => {
  if (message.type === 'GET_PAGE_INFO') {
    const adapter = getAdapterForUrl(window.location.href);
    if (!adapter) {
      const resp: PageInfoResponse = { ok: true, supported: false };
      sendResponse(resp);
      return false;
    }
    const quick = adapter.getQuickInfo(document, window.location.href);
    const resp: PageInfoResponse = {
      ok: true,
      supported: true,
      platform: adapter.id,
      title: quick.title,
      url: window.location.href,
      turnCount: quick.turnCount,
    };
    sendResponse(resp);
    return false;
  }

  if (message.type === 'EXTRACT_CONVERSATION') {
    extractConversationFromDocument(document, window.location.href)
      .then((conversation) => {
        const resp: ExtractionResponse = { ok: true, conversation };
        sendResponse(resp);
      })
      .catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : 'Failed to extract conversation';
        const resp: ExtractionResponse = { ok: false, error: msg };
        sendResponse(resp);
      });
    return true;
  }

  return false;
});
