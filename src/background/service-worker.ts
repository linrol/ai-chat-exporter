import {
  activateCreemLicense,
  deactivateCreemLicense,
  validateStoredCreemLicense,
} from '../lib/creem';
import {
  getLicenseState,
  saveChat,
  setPrintPayload,
} from '../lib/storage';
import type { RuntimeMessage } from '../types';

chrome.runtime.onInstalled.addListener(() => {
  void validateStoredCreemLicense(false);
});

chrome.runtime.onStartup.addListener(() => {
  void validateStoredCreemLicense(false);
});

chrome.runtime.onMessage.addListener((message: RuntimeMessage, _sender, sendResponse) => {
  const handle = async () => {
    switch (message.type) {
      case 'GET_LICENSE_STATE': {
        const state = await validateStoredCreemLicense(false);
        return { ok: true, license: state };
      }

      case 'ACTIVATE_LICENSE': {
        const state = await activateCreemLicense(message.licenseKey);
        return { ok: true, license: state };
      }

      case 'VALIDATE_LICENSE': {
        const state = await validateStoredCreemLicense(Boolean(message.force));
        return { ok: true, license: state };
      }

      case 'DEACTIVATE_LICENSE': {
        const state = await deactivateCreemLicense();
        return { ok: true, license: state };
      }

      case 'OPEN_PRINT_VIEW': {
        await setPrintPayload(message.payload);
        const url = chrome.runtime.getURL('print.html');
        await chrome.tabs.create({ url });
        return { ok: true };
      }

      case 'SAVE_CURRENT_CHAT': {
        const license = await getLicenseState();
        const saved = await saveChat(message.conversation, {
          folderId: message.folderId,
          tags: message.tags,
          isPro: license.isPro,
        });
        return { ok: true, savedChat: saved };
      }

      default:
        return { ok: false, error: 'Unhandled message type' };
    }
  };

  handle()
    .then((res) => sendResponse(res))
    .catch((err: unknown) => {
      const msg = err instanceof Error ? err.message : 'Unexpected background error';
      sendResponse({ ok: false, error: msg });
    });

  // Keep message channel open for async sendResponse
  return true;
});
