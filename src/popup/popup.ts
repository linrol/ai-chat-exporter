import { APP_CONFIG, EXPORT_FORMATS, PLATFORM_LABELS } from '../config';
import { executeExport } from '../exporters';
import { escapeHtml } from '../exporters/markdownToHtml';
import {
  createFolder,
  deleteFolder,
  deleteSavedChat,
  filterSavedChats,
  getFolders,
  getLicenseState,
  getPreferences,
  getSavedChats,
  ProRequiredError,
  saveChat,
  setPreferences,
  updateSavedChatMeta,
} from '../lib/storage';
import type {
  Conversation,
  ExportFormat,
  ExtractionResponse,
  Folder,
  LicenseState,
  PageInfoResponse,
  PlatformId,
  SavedChat,
  UserPreferences,
} from '../types';

// State
let activeTabId: number | null = null;
let pageInfo: PageInfoResponse | null = null;
let license: LicenseState = {
  isPro: false,
  licenseKey: null,
  instanceId: null,
  instanceName: null,
  status: 'inactive',
  validatedAt: null,
  expiresAt: null,
};
let preferences: UserPreferences = {
  showFloatingWidget: true,
  includeTimestamps: false,
  includeMetadataHeader: true,
  obsidianTagsPrefix: 'ai-chat',
  defaultFolderId: null,
};
let folders: Folder[] = [];
let savedChats: SavedChat[] = [];
let selectedFolderFilter: string | 'all' | 'unfiled' = 'all';
let selectedPlatformFilter: PlatformId | 'all' = 'all';
let searchQuery = '';

// DOM refs
const tierBadgeBtn = document.getElementById('tierBadgeBtn') as HTMLButtonElement;
const tierBadgeText = document.getElementById('tierBadgeText') as HTMLSpanElement;
const libraryCount = document.getElementById('libraryCount') as HTMLSpanElement;
const toastEl = document.getElementById('toast') as HTMLDivElement;

const activeChatCard = document.getElementById('activeChatCard') as HTMLDivElement;
const exportWorkspace = document.getElementById('exportWorkspace') as HTMLDivElement;
const saveFolderSelect = document.getElementById('saveFolderSelect') as HTMLSelectElement;
const saveTagsInput = document.getElementById('saveTagsInput') as HTMLInputElement;
const tagsProBadge = document.getElementById('tagsProBadge') as HTMLSpanElement;
const saveChatBtn = document.getElementById('saveChatBtn') as HTMLButtonElement;
const freeFormatsGrid = document.getElementById('freeFormatsGrid') as HTMLDivElement;
const proFormatsGrid = document.getElementById('proFormatsGrid') as HTMLDivElement;
const proSectionHint = document.getElementById('proSectionHint') as HTMLSpanElement;

const prefWidget = document.getElementById('prefWidget') as HTMLInputElement;
const prefHeader = document.getElementById('prefHeader') as HTMLInputElement;
const prefTimestamps = document.getElementById('prefTimestamps') as HTMLInputElement;

const librarySearch = document.getElementById('librarySearch') as HTMLInputElement;
const searchProBadge = document.getElementById('searchProBadge') as HTMLSpanElement;
const folderChips = document.getElementById('folderChips') as HTMLDivElement;
const addFolderBtn = document.getElementById('addFolderBtn') as HTMLButtonElement;
const newFolderForm = document.getElementById('newFolderForm') as HTMLDivElement;
const newFolderName = document.getElementById('newFolderName') as HTMLInputElement;
const confirmFolderBtn = document.getElementById('confirmFolderBtn') as HTMLButtonElement;
const cancelFolderBtn = document.getElementById('cancelFolderBtn') as HTMLButtonElement;
const savedChatsList = document.getElementById('savedChatsList') as HTMLDivElement;

// Pro Modal refs
const proModal = document.getElementById('proModal') as HTMLDivElement;
const proModalBackdrop = document.getElementById('proModalBackdrop') as HTMLDivElement;
const closeProModal = document.getElementById('closeProModal') as HTMLButtonElement;
const proBenefitsBox = document.getElementById('proBenefitsBox') as HTMLDivElement;
const creemCheckoutLink = document.getElementById('creemCheckoutLink') as HTMLAnchorElement;
const activeLicenseBox = document.getElementById('activeLicenseBox') as HTMLDivElement;
const activeLicenseStatus = document.getElementById('activeLicenseStatus') as HTMLElement;
const activeLicenseMeta = document.getElementById('activeLicenseMeta') as HTMLDivElement;
const revalidateLicenseBtn = document.getElementById('revalidateLicenseBtn') as HTMLButtonElement;
const deactivateLicenseBtn = document.getElementById('deactivateLicenseBtn') as HTMLButtonElement;
const licenseKeyInput = document.getElementById('licenseKeyInput') as HTMLInputElement;
const activateLicenseBtn = document.getElementById('activateLicenseBtn') as HTMLButtonElement;
const licenseFeedback = document.getElementById('licenseFeedback') as HTMLDivElement;
const devKeyHelper = document.getElementById('devKeyHelper') as HTMLDivElement;
const devKeyCode = document.getElementById('devKeyCode') as HTMLElement;
const fillDevKeyBtn = document.getElementById('fillDevKeyBtn') as HTMLButtonElement;

let toastTimer: number | null = null;
function showToast(msg: string, isError = false): void {
  toastEl.textContent = msg;
  toastEl.className = `toast${isError ? ' error' : ''}`;
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastEl.classList.add('hidden');
  }, 3200);
}

function maskKey(key: string | null): string {
  if (!key) return '';
  if (key.length <= 8) return key;
  return `${key.slice(0, 5)}••••${key.slice(-4)}`;
}

function openProModal(hintMessage?: string): void {
  licenseFeedback.textContent = hintMessage || '';
  licenseFeedback.className = 'license-feedback';
  renderProModal();
  proModal.classList.remove('hidden');
}

function hideProModal(): void {
  proModal.classList.add('hidden');
}

function renderProModal(): void {
  creemCheckoutLink.href = APP_CONFIG.CREEM_CHECKOUT_URL;

  if (APP_CONFIG.ALLOW_DEV_TEST_KEY && APP_CONFIG.DEV_TEST_LICENSE_KEYS.length > 0) {
    devKeyCode.textContent = APP_CONFIG.DEV_TEST_LICENSE_KEYS[0];
    devKeyHelper.classList.remove('hidden');
  } else {
    devKeyHelper.classList.add('hidden');
  }

  if (license.isPro) {
    proBenefitsBox.classList.add('hidden');
    activeLicenseBox.classList.remove('hidden');
    activeLicenseStatus.textContent =
      license.status === 'dev' ? 'Pro Active (Dev Test Key)' : 'ChatVault Pro Active';
    const verified = license.validatedAt
      ? new Date(license.validatedAt).toLocaleString()
      : 'Just now';
    activeLicenseMeta.textContent = `Key: ${maskKey(license.licenseKey)} · Last verified: ${verified}`;
  } else {
    proBenefitsBox.classList.remove('hidden');
    activeLicenseBox.classList.add('hidden');
  }
}

function renderTierUi(): void {
  if (license.isPro) {
    tierBadgeBtn.classList.add('pro');
    tierBadgeText.textContent = license.status === 'dev' ? 'PRO · DEV' : 'PRO';
    tagsProBadge.classList.add('hidden');
    searchProBadge.classList.add('hidden');
    proSectionHint.textContent = 'Pro Unlocked ✓';
    saveTagsInput.placeholder = 'Tags (e.g. coding, research)';
    librarySearch.placeholder = 'Search titles, tags & full chat content...';
  } else {
    tierBadgeBtn.classList.remove('pro');
    tierBadgeText.textContent = 'Free · Upgrade';
    tagsProBadge.classList.remove('hidden');
    searchProBadge.classList.remove('hidden');
    proSectionHint.textContent = 'Unlock Pro →';
    saveTagsInput.placeholder = 'Tags (Pro feature)';
    librarySearch.placeholder = 'Full-text local search (Pro)...';
  }

  renderFormatButtons();
  renderFolderChips();
}

function renderFormatButtons(): void {
  const renderList = (container: HTMLElement, proOnly: boolean) => {
    const items = EXPORT_FORMATS.filter((f) => f.proOnly === proOnly);
    container.innerHTML = items
      .map((fmt) => {
        const badge = fmt.proOnly && !license.isPro ? '<span class="pro-badge">PRO</span>' : '';
        return `
          <button type="button" class="format-btn" data-format="${fmt.id}" title="${escapeHtml(fmt.description)}">
            <div class="format-btn-top">
              <span class="format-name">${escapeHtml(fmt.shortLabel)}</span>
              ${badge}
            </div>
            <span class="format-desc">${escapeHtml(fmt.description)}</span>
          </button>
        `;
      })
      .join('');

    container.querySelectorAll<HTMLButtonElement>('[data-format]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const fmt = btn.dataset.format as ExportFormat;
        void handleExportActiveChat(fmt);
      });
    });
  };

  renderList(freeFormatsGrid, false);
  renderList(proFormatsGrid, true);
}

function renderActiveChatCard(): void {
  if (!pageInfo || !pageInfo.supported || !pageInfo.platform) {
    exportWorkspace.classList.add('hidden');
    activeChatCard.innerHTML = `
      <div class="unsupported-box">
        <p>Open a conversation on ChatGPT, Claude, or Gemini to export or save it locally.</p>
        <div class="quick-links">
          <a class="quick-link" href="https://chatgpt.com" target="_blank" rel="noopener noreferrer">ChatGPT ↗</a>
          <a class="quick-link" href="https://claude.ai" target="_blank" rel="noopener noreferrer">Claude ↗</a>
          <a class="quick-link" href="https://gemini.google.com" target="_blank" rel="noopener noreferrer">Gemini ↗</a>
        </div>
      </div>
    `;
    return;
  }

  const meta = PLATFORM_LABELS[pageInfo.platform];
  exportWorkspace.classList.remove('hidden');
  activeChatCard.innerHTML = `
    <div class="chat-card-top">
      <span class="platform-pill" style="background:${meta.badgeBg};color:${meta.textColor};">
        ${escapeHtml(meta.name)}
      </span>
      <span class="turn-badge">${pageInfo.turnCount ?? 0} messages detected</span>
    </div>
    <div class="chat-title" title="${escapeHtml(pageInfo.title || '')}">
      ${escapeHtml(pageInfo.title || 'Active Conversation')}
    </div>
  `;
}

function renderSaveFolderDropdown(): void {
  const options = [
    `<option value="">No folder (Unfiled)</option>`,
    ...folders.map(
      (f) => `<option value="${escapeHtml(f.id)}">${escapeHtml(f.name)}</option>`
    ),
  ];
  saveFolderSelect.innerHTML = options.join('');
}

function renderFolderChips(): void {
  const countByFolder = new Map<string, number>();
  let unfiledCount = 0;
  for (const chat of savedChats) {
    if (!chat.folderId) {
      unfiledCount++;
    } else {
      countByFolder.set(chat.folderId, (countByFolder.get(chat.folderId) ?? 0) + 1);
    }
  }

  const chips: string[] = [
    `<button type="button" class="chip ${selectedFolderFilter === 'all' ? 'active' : ''}" data-folder="all">All (${savedChats.length})</button>`,
    `<button type="button" class="chip ${selectedFolderFilter === 'unfiled' ? 'active' : ''}" data-folder="unfiled">Unfiled (${unfiledCount})</button>`,
    ...folders.map((f) => {
      const c = countByFolder.get(f.id) ?? 0;
      const active = selectedFolderFilter === f.id ? 'active' : '';
      return `
        <button type="button" class="chip ${active}" data-folder="${escapeHtml(f.id)}">
          <span class="folder-dot" style="background:${escapeHtml(f.color)};"></span>
          <span>${escapeHtml(f.name)} (${c})</span>
          <span class="chip-del" data-del-folder="${escapeHtml(f.id)}" title="Delete folder">×</span>
        </button>
      `;
    }),
  ];

  folderChips.innerHTML = chips.join('');
  addFolderBtn.textContent = license.isPro
    ? '+ Folder'
    : `+ Folder (${folders.length}/${APP_CONFIG.FREE_TIER.MAX_FOLDERS})`;

  folderChips.querySelectorAll<HTMLElement>('[data-folder]').forEach((chip) => {
    chip.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      const delId = target.dataset.delFolder;
      if (delId) {
        e.stopPropagation();
        void handleDeleteFolder(delId);
        return;
      }
      selectedFolderFilter = (chip.dataset.folder as string) || 'all';
      renderFolderChips();
      renderSavedChats();
    });
  });
}

function renderSavedChats(): void {
  libraryCount.textContent = String(savedChats.length);

  const filtered = filterSavedChats(savedChats, {
    query: license.isPro ? searchQuery : '',
    folderId: selectedFolderFilter,
    platform: selectedPlatformFilter,
  });

  if (filtered.length === 0) {
    savedChatsList.innerHTML = `
      <div class="empty-state">
        ${
          savedChats.length === 0
            ? 'No saved chats yet. Open ChatGPT, Claude, or Gemini and click "Save" to build your local archive.'
            : 'No saved chats match the current filter.'
        }
      </div>
    `;
    return;
  }

  savedChatsList.innerHTML = filtered
    .map((chat) => {
      const meta = PLATFORM_LABELS[chat.platform];
      const dateStr = new Date(chat.updatedAt).toLocaleDateString();
      const folderOpts = [
        `<option value="" ${chat.folderId === null ? 'selected' : ''}>Unfiled</option>`,
        ...folders.map(
          (f) =>
            `<option value="${escapeHtml(f.id)}" ${chat.folderId === f.id ? 'selected' : ''}>${escapeHtml(
              f.name
            )}</option>`
        ),
      ].join('');

      const tagsHtml =
        chat.tags.length > 0
          ? `<div class="saved-tags">${chat.tags
              .map((t) => `<span class="tag-pill">#${escapeHtml(t)}</span>`)
              .join('')}</div>`
          : '';

      return `
        <article class="saved-item" data-chat-id="${escapeHtml(chat.id)}">
          <div class="saved-item-top">
            <span class="platform-pill" style="background:${meta.badgeBg};color:${meta.textColor};">
              ${escapeHtml(meta.name)}
            </span>
            <span class="turn-badge">${chat.turnCount} msgs · ${escapeHtml(dateStr)}</span>
          </div>
          <a class="saved-title" href="${escapeHtml(chat.url)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(chat.title)}">
            ${escapeHtml(chat.title)}
          </a>
          ${chat.excerpt ? `<div class="saved-excerpt">${escapeHtml(chat.excerpt)}</div>` : ''}
          ${tagsHtml}
          <div class="saved-actions">
            <select class="mini-select" data-move-chat="${escapeHtml(chat.id)}" aria-label="Folder">
              ${folderOpts}
            </select>
            <div class="mini-btns">
              <button type="button" class="mini-btn" data-reexport="markdown" data-id="${escapeHtml(chat.id)}">MD</button>
              <button type="button" class="mini-btn" data-reexport="pdf" data-id="${escapeHtml(chat.id)}">PDF</button>
              <button type="button" class="mini-btn" data-reexport="obsidian" data-id="${escapeHtml(chat.id)}">Obs</button>
              <button type="button" class="mini-btn" data-edit-tags="${escapeHtml(chat.id)}" title="Edit tags">#</button>
              <button type="button" class="mini-btn mini-btn-del" data-del-chat="${escapeHtml(chat.id)}" title="Delete">✕</button>
            </div>
          </div>
        </article>
      `;
    })
    .join('');

  savedChatsList.querySelectorAll<HTMLSelectElement>('[data-move-chat]').forEach((sel) => {
    sel.addEventListener('change', async () => {
      const chatId = sel.dataset.moveChat!;
      const folderId = sel.value || null;
      await updateSavedChatMeta(chatId, { folderId }, license.isPro);
      await reloadLibraryData();
      showToast('Moved chat to folder');
    });
  });

  savedChatsList.querySelectorAll<HTMLButtonElement>('[data-reexport]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const format = btn.dataset.reexport as ExportFormat;
      const chatId = btn.dataset.id!;
      const chat = savedChats.find((c) => c.id === chatId);
      if (!chat) return;
      const fmtMeta = EXPORT_FORMATS.find((f) => f.id === format);
      if (fmtMeta?.proOnly && !license.isPro) {
        openProModal(`${fmtMeta.label} is a ChatVault Pro feature.`);
        return;
      }
      const folderName = folders.find((f) => f.id === chat.folderId)?.name ?? null;
      try {
        const res = await executeExport(chat.conversation, format, {
          includeMetadataHeader: preferences.includeMetadataHeader,
          includeTimestamps: preferences.includeTimestamps,
          tags: chat.tags,
          folderName,
        });
        showToast(res.message);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Export failed', true);
      }
    });
  });

  savedChatsList.querySelectorAll<HTMLButtonElement>('[data-edit-tags]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!license.isPro) {
        openProModal('Custom tags & local search are included in ChatVault Pro.');
        return;
      }
      const chatId = btn.dataset.editTags!;
      const chat = savedChats.find((c) => c.id === chatId);
      if (!chat) return;
      const next = window.prompt('Edit tags (comma-separated):', chat.tags.join(', '));
      if (next === null) return;
      const parsed = next
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      await updateSavedChatMeta(chatId, { tags: parsed }, license.isPro);
      await reloadLibraryData();
      showToast('Updated tags');
    });
  });

  savedChatsList.querySelectorAll<HTMLButtonElement>('[data-del-chat]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const chatId = btn.dataset.delChat!;
      await deleteSavedChat(chatId);
      await reloadLibraryData();
      showToast('Removed from saved library');
    });
  });
}

async function extractFromActiveTab(): Promise<Conversation> {
  if (activeTabId === null) {
    throw new Error('No active browser tab found.');
  }
  const resp = (await chrome.tabs.sendMessage(activeTabId, {
    type: 'EXTRACT_CONVERSATION',
  })) as ExtractionResponse | undefined;

  if (!resp?.ok || !resp.conversation) {
    throw new Error(
      resp?.error || 'Could not read messages from this page. Refresh the tab and try again.'
    );
  }
  return resp.conversation;
}

async function handleExportActiveChat(format: ExportFormat): Promise<void> {
  const fmtMeta = EXPORT_FORMATS.find((f) => f.id === format);
  if (fmtMeta?.proOnly && !license.isPro) {
    openProModal(`${fmtMeta.label} requires ChatVault Pro.`);
    return;
  }

  try {
    const conversation = await extractFromActiveTab();
    const folderId = saveFolderSelect.value || null;
    const folderName = folders.find((f) => f.id === folderId)?.name ?? null;
    const tags = license.isPro
      ? saveTagsInput.value
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean)
      : [];

    const res = await executeExport(conversation, format, {
      includeMetadataHeader: preferences.includeMetadataHeader,
      includeTimestamps: preferences.includeTimestamps,
      folderName,
      tags,
    });
    showToast(res.message);
  } catch (err) {
    showToast(err instanceof Error ? err.message : 'Export failed', true);
  }
}

async function handleSaveActiveChat(): Promise<void> {
  const rawTags = saveTagsInput.value
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);

  if (rawTags.length > 0 && !license.isPro) {
    openProModal('Custom tags require ChatVault Pro. Clear tags or upgrade to Pro.');
    return;
  }

  try {
    const conversation = await extractFromActiveTab();
    const folderId = saveFolderSelect.value || null;
    await saveChat(conversation, {
      folderId,
      tags: rawTags,
      isPro: license.isPro,
    });
    saveTagsInput.value = '';
    await reloadLibraryData();
    showToast('Saved chat to local library');
  } catch (err) {
    if (err instanceof ProRequiredError) {
      openProModal(err.message);
      return;
    }
    showToast(err instanceof Error ? err.message : 'Failed to save chat', true);
  }
}

async function handleDeleteFolder(folderId: string): Promise<void> {
  await deleteFolder(folderId);
  if (selectedFolderFilter === folderId) {
    selectedFolderFilter = 'all';
  }
  await reloadLibraryData();
  showToast('Folder deleted');
}

async function reloadLibraryData(): Promise<void> {
  [folders, savedChats] = await Promise.all([getFolders(), getSavedChats()]);
  renderSaveFolderDropdown();
  renderFolderChips();
  renderSavedChats();
}

async function refreshLicenseState(): Promise<void> {
  try {
    const res = (await chrome.runtime.sendMessage({ type: 'GET_LICENSE_STATE' })) as {
      ok: boolean;
      license?: LicenseState;
    };
    if (res?.ok && res.license) {
      license = res.license;
    } else {
      license = await getLicenseState();
    }
  } catch {
    license = await getLicenseState();
  }
  renderTierUi();
  renderProModal();
}

async function queryActiveTab(): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  activeTabId = tab?.id ?? null;

  if (activeTabId === null) {
    pageInfo = { ok: true, supported: false };
    renderActiveChatCard();
    return;
  }

  try {
    const resp = (await chrome.tabs.sendMessage(activeTabId, {
      type: 'GET_PAGE_INFO',
    })) as PageInfoResponse | undefined;
    pageInfo = resp ?? { ok: true, supported: false };
  } catch {
    pageInfo = { ok: true, supported: false };
  }
  renderActiveChatCard();
}

function bindEvents(): void {
  // Tabs
  document.querySelectorAll<HTMLButtonElement>('.tab').forEach((tabBtn) => {
    tabBtn.addEventListener('click', () => {
      const target = tabBtn.dataset.tab;
      document.querySelectorAll('.tab').forEach((t) => {
        t.classList.toggle('active', t === tabBtn);
        t.setAttribute('aria-selected', String(t === tabBtn));
      });
      document.getElementById('tabExport')?.classList.toggle('active', target === 'export');
      document.getElementById('tabLibrary')?.classList.toggle('active', target === 'library');
    });
  });

  // Save active chat
  saveChatBtn.addEventListener('click', () => {
    void handleSaveActiveChat();
  });

  saveTagsInput.addEventListener('focus', () => {
    if (!license.isPro) {
      saveTagsInput.blur();
      openProModal('Add unlimited tags to organize your chats with ChatVault Pro.');
    }
  });

  // Preferences
  prefWidget.addEventListener('change', async () => {
    preferences = await setPreferences({ showFloatingWidget: prefWidget.checked });
    showToast(prefWidget.checked ? 'Floating widget enabled' : 'Floating widget hidden');
  });
  prefHeader.addEventListener('change', async () => {
    preferences = await setPreferences({ includeMetadataHeader: prefHeader.checked });
  });
  prefTimestamps.addEventListener('change', async () => {
    preferences = await setPreferences({ includeTimestamps: prefTimestamps.checked });
  });

  // Library Search (Pro)
  librarySearch.addEventListener('focus', () => {
    if (!license.isPro) {
      librarySearch.blur();
      openProModal('Full-text local search across all saved chats is a ChatVault Pro feature.');
    }
  });
  librarySearch.addEventListener('input', () => {
    if (!license.isPro) return;
    searchQuery = librarySearch.value;
    renderSavedChats();
  });

  // Platform filters
  document.querySelectorAll<HTMLButtonElement>('.filter-pill').forEach((pill) => {
    pill.addEventListener('click', () => {
      selectedPlatformFilter = (pill.dataset.platform as PlatformId | 'all') || 'all';
      document.querySelectorAll('.filter-pill').forEach((p) => p.classList.toggle('active', p === pill));
      renderSavedChats();
    });
  });

  // Folders
  addFolderBtn.addEventListener('click', () => {
    if (!license.isPro && folders.length >= APP_CONFIG.FREE_TIER.MAX_FOLDERS) {
      openProModal(
        `Free plan supports up to ${APP_CONFIG.FREE_TIER.MAX_FOLDERS} folders. Upgrade to ChatVault Pro for unlimited folders & tags.`
      );
      return;
    }
    newFolderForm.classList.remove('hidden');
    newFolderName.value = '';
    newFolderName.focus();
  });

  cancelFolderBtn.addEventListener('click', () => {
    newFolderForm.classList.add('hidden');
  });

  confirmFolderBtn.addEventListener('click', async () => {
    try {
      await createFolder(newFolderName.value, undefined, license.isPro);
      newFolderForm.classList.add('hidden');
      await reloadLibraryData();
      showToast('Folder created');
    } catch (err) {
      if (err instanceof ProRequiredError) {
        newFolderForm.classList.add('hidden');
        openProModal(err.message);
        return;
      }
      showToast(err instanceof Error ? err.message : 'Could not create folder', true);
    }
  });

  newFolderName.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      confirmFolderBtn.click();
    }
  });

  // Pro Modal triggers
  tierBadgeBtn.addEventListener('click', () => openProModal());
  proSectionHint.addEventListener('click', () => openProModal());
  closeProModal.addEventListener('click', hideProModal);
  proModalBackdrop.addEventListener('click', hideProModal);

  fillDevKeyBtn.addEventListener('click', () => {
    licenseKeyInput.value = APP_CONFIG.DEV_TEST_LICENSE_KEYS[0] ?? '';
    licenseKeyInput.focus();
  });

  activateLicenseBtn.addEventListener('click', async () => {
    const key = licenseKeyInput.value.trim();
    if (!key) {
      licenseFeedback.textContent = 'Please paste a license key first.';
      licenseFeedback.className = 'license-feedback err';
      return;
    }

    activateLicenseBtn.disabled = true;
    activateLicenseBtn.textContent = 'Activating...';
    licenseFeedback.textContent = 'Verifying license via Creem...';
    licenseFeedback.className = 'license-feedback';

    try {
      const res = (await chrome.runtime.sendMessage({
        type: 'ACTIVATE_LICENSE',
        licenseKey: key,
      })) as { ok: boolean; license?: LicenseState; error?: string };

      if (!res?.ok || !res.license) {
        throw new Error(res?.error || 'License activation failed.');
      }

      license = res.license;
      licenseKeyInput.value = '';
      licenseFeedback.textContent = license.message || 'Pro unlocked!';
      licenseFeedback.className = 'license-feedback ok';
      renderTierUi();
      renderProModal();
      renderSavedChats();
      showToast('ChatVault Pro unlocked!');
    } catch (err) {
      licenseFeedback.textContent =
        err instanceof Error ? err.message : 'Could not activate license.';
      licenseFeedback.className = 'license-feedback err';
    } finally {
      activateLicenseBtn.disabled = false;
      activateLicenseBtn.textContent = 'Activate';
    }
  });

  revalidateLicenseBtn.addEventListener('click', async () => {
    revalidateLicenseBtn.disabled = true;
    try {
      const res = (await chrome.runtime.sendMessage({
        type: 'VALIDATE_LICENSE',
        force: true,
      })) as { ok: boolean; license?: LicenseState; error?: string };
      if (res?.ok && res.license) {
        license = res.license;
        renderTierUi();
        renderProModal();
        licenseFeedback.textContent = license.message || 'License verified.';
        licenseFeedback.className = license.isPro ? 'license-feedback ok' : 'license-feedback err';
      }
    } finally {
      revalidateLicenseBtn.disabled = false;
    }
  });

  deactivateLicenseBtn.addEventListener('click', async () => {
    deactivateLicenseBtn.disabled = true;
    try {
      const res = (await chrome.runtime.sendMessage({
        type: 'DEACTIVATE_LICENSE',
      })) as { ok: boolean; license?: LicenseState };
      if (res?.ok && res.license) {
        license = res.license;
        renderTierUi();
        renderProModal();
        renderSavedChats();
        licenseFeedback.textContent = 'License deactivated on this browser.';
        licenseFeedback.className = 'license-feedback';
      }
    } finally {
      deactivateLicenseBtn.disabled = false;
    }
  });
}

async function init(): Promise<void> {
  bindEvents();
  preferences = await getPreferences();
  prefWidget.checked = preferences.showFloatingWidget;
  prefHeader.checked = preferences.includeMetadataHeader;
  prefTimestamps.checked = preferences.includeTimestamps;

  await Promise.all([refreshLicenseState(), reloadLibraryData(), queryActiveTab()]);
}

void init();
