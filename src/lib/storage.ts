import { APP_CONFIG, FOLDER_COLORS } from '../config';
import type {
  Conversation,
  Folder,
  LicenseState,
  PlatformId,
  PrintPayload,
  SavedChat,
  UserPreferences,
} from '../types';

export const STORAGE_KEYS = {
  FOLDERS: 'cv_folders',
  SAVED_CHATS: 'cv_saved_chats',
  LICENSE: 'cv_license',
  PREFERENCES: 'cv_preferences',
  PRINT_PAYLOAD: 'cv_print_payload',
  INSTANCE_NAME: 'cv_instance_name',
} as const;

export const DEFAULT_LICENSE_STATE: LicenseState = {
  isPro: false,
  licenseKey: null,
  instanceId: null,
  instanceName: null,
  status: 'inactive',
  validatedAt: null,
  expiresAt: null,
};

export const DEFAULT_PREFERENCES: UserPreferences = {
  showFloatingWidget: true,
  includeTimestamps: false,
  includeMetadataHeader: true,
  obsidianTagsPrefix: 'ai-chat',
  defaultFolderId: null,
};

export class ProRequiredError extends Error {
  readonly code = 'PRO_REQUIRED';
  constructor(message: string) {
    super(message);
    this.name = 'ProRequiredError';
  }
}

function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export async function getFolders(): Promise<Folder[]> {
  const res = await chrome.storage.local.get(STORAGE_KEYS.FOLDERS);
  const folders = res[STORAGE_KEYS.FOLDERS] as Folder[] | undefined;
  return Array.isArray(folders) ? folders : [];
}

export async function createFolder(
  name: string,
  color: string | undefined,
  isPro: boolean
): Promise<Folder> {
  const trimmed = name.trim();
  if (!trimmed) {
    throw new Error('Folder name cannot be empty.');
  }
  const folders = await getFolders();
  if (!isPro && folders.length >= APP_CONFIG.FREE_TIER.MAX_FOLDERS) {
    throw new ProRequiredError(
      `Free plan includes up to ${APP_CONFIG.FREE_TIER.MAX_FOLDERS} folders. Upgrade to Pro for unlimited folders & tags.`
    );
  }
  if (folders.some((f) => f.name.toLowerCase() === trimmed.toLowerCase())) {
    throw new Error(`A folder named "${trimmed}" already exists.`);
  }

  const folder: Folder = {
    id: generateId('fld'),
    name: trimmed,
    color: color || FOLDER_COLORS[folders.length % FOLDER_COLORS.length],
    createdAt: new Date().toISOString(),
  };

  await chrome.storage.local.set({ [STORAGE_KEYS.FOLDERS]: [...folders, folder] });
  return folder;
}

export async function deleteFolder(folderId: string): Promise<void> {
  const [folders, chats] = await Promise.all([getFolders(), getSavedChats()]);
  const nextFolders = folders.filter((f) => f.id !== folderId);
  const nextChats = chats.map((c) =>
    c.folderId === folderId ? { ...c, folderId: null, updatedAt: new Date().toISOString() } : c
  );
  await chrome.storage.local.set({
    [STORAGE_KEYS.FOLDERS]: nextFolders,
    [STORAGE_KEYS.SAVED_CHATS]: nextChats,
  });
}

export async function getSavedChats(): Promise<SavedChat[]> {
  const res = await chrome.storage.local.get(STORAGE_KEYS.SAVED_CHATS);
  const chats = res[STORAGE_KEYS.SAVED_CHATS] as SavedChat[] | undefined;
  return Array.isArray(chats) ? chats : [];
}

function buildExcerpt(conversation: Conversation): string {
  const firstUser = conversation.turns.find((t) => t.role === 'user');
  const firstAssistant = conversation.turns.find((t) => t.role === 'assistant');
  const raw = (firstUser?.markdown || firstAssistant?.markdown || '')
    .replace(/```[\s\S]*?```/g, '[code]')
    .replace(/\s+/g, ' ')
    .trim();
  return raw.slice(0, 160);
}

export async function saveChat(
  conversation: Conversation,
  options: {
    folderId?: string | null;
    tags?: string[];
    notes?: string;
    isPro?: boolean;
  } = {}
): Promise<SavedChat> {
  const chats = await getSavedChats();
  const now = new Date().toISOString();
  const existingIdx = chats.findIndex((c) => c.id === conversation.id);

  const normalizedTags = (options.tags ?? [])
    .map((t) => t.trim().replace(/^#/, ''))
    .filter(Boolean);

  if (normalizedTags.length > 0 && !options.isPro) {
    throw new ProRequiredError('Custom tags are a Pro feature. Upgrade to unlock unlimited tags & search.');
  }

  if (existingIdx >= 0) {
    const prev = chats[existingIdx];
    const updated: SavedChat = {
      ...prev,
      title: conversation.title,
      url: conversation.url,
      folderId: options.folderId !== undefined ? options.folderId : prev.folderId,
      tags: options.tags !== undefined ? normalizedTags : prev.tags,
      notes: options.notes !== undefined ? options.notes : prev.notes,
      updatedAt: now,
      excerpt: buildExcerpt(conversation),
      turnCount: conversation.turns.length,
      conversation,
    };
    const next = [...chats];
    next[existingIdx] = updated;
    await chrome.storage.local.set({ [STORAGE_KEYS.SAVED_CHATS]: next });
    return updated;
  }

  const created: SavedChat = {
    id: conversation.id,
    platform: conversation.platform,
    title: conversation.title,
    url: conversation.url,
    folderId: options.folderId ?? null,
    tags: normalizedTags,
    notes: options.notes ?? '',
    savedAt: now,
    updatedAt: now,
    excerpt: buildExcerpt(conversation),
    turnCount: conversation.turns.length,
    conversation,
  };

  await chrome.storage.local.set({ [STORAGE_KEYS.SAVED_CHATS]: [created, ...chats] });
  return created;
}

export async function updateSavedChatMeta(
  chatId: string,
  patch: { folderId?: string | null; tags?: string[]; notes?: string; title?: string },
  isPro: boolean
): Promise<SavedChat | null> {
  const chats = await getSavedChats();
  const idx = chats.findIndex((c) => c.id === chatId);
  if (idx < 0) return null;

  if (patch.tags && patch.tags.length > 0 && !isPro) {
    throw new ProRequiredError('Custom tags are a Pro feature.');
  }

  const prev = chats[idx];
  const updated: SavedChat = {
    ...prev,
    ...(patch.title !== undefined ? { title: patch.title.trim() || prev.title } : {}),
    ...(patch.folderId !== undefined ? { folderId: patch.folderId } : {}),
    ...(patch.tags !== undefined
      ? { tags: patch.tags.map((t) => t.trim().replace(/^#/, '')).filter(Boolean) }
      : {}),
    ...(patch.notes !== undefined ? { notes: patch.notes } : {}),
    updatedAt: new Date().toISOString(),
  };

  const next = [...chats];
  next[idx] = updated;
  await chrome.storage.local.set({ [STORAGE_KEYS.SAVED_CHATS]: next });
  return updated;
}

export async function deleteSavedChat(chatId: string): Promise<void> {
  const chats = await getSavedChats();
  await chrome.storage.local.set({
    [STORAGE_KEYS.SAVED_CHATS]: chats.filter((c) => c.id !== chatId),
  });
}

export interface SearchFilter {
  query?: string;
  folderId?: string | 'all' | 'unfiled';
  platform?: PlatformId | 'all';
  tag?: string | null;
}

export function filterSavedChats(chats: SavedChat[], filter: SearchFilter): SavedChat[] {
  const q = (filter.query ?? '').trim().toLowerCase();

  return chats
    .filter((chat) => {
      if (filter.platform && filter.platform !== 'all' && chat.platform !== filter.platform) {
        return false;
      }
      if (filter.folderId && filter.folderId !== 'all') {
        if (filter.folderId === 'unfiled' && chat.folderId !== null) return false;
        if (filter.folderId !== 'unfiled' && chat.folderId !== filter.folderId) return false;
      }
      if (filter.tag && !chat.tags.some((t) => t.toLowerCase() === filter.tag!.toLowerCase())) {
        return false;
      }
      if (!q) return true;

      if (chat.title.toLowerCase().includes(q)) return true;
      if (chat.excerpt.toLowerCase().includes(q)) return true;
      if (chat.notes.toLowerCase().includes(q)) return true;
      if (chat.tags.some((t) => t.toLowerCase().includes(q))) return true;
      if (chat.conversation.turns.some((turn) => turn.markdown.toLowerCase().includes(q))) {
        return true;
      }
      return false;
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function getLicenseState(): Promise<LicenseState> {
  const res = await chrome.storage.local.get(STORAGE_KEYS.LICENSE);
  const stored = res[STORAGE_KEYS.LICENSE] as LicenseState | undefined;
  return stored ? { ...DEFAULT_LICENSE_STATE, ...stored } : { ...DEFAULT_LICENSE_STATE };
}

export async function setLicenseState(state: LicenseState): Promise<void> {
  await chrome.storage.local.set({ [STORAGE_KEYS.LICENSE]: state });
}

export async function getPreferences(): Promise<UserPreferences> {
  const res = await chrome.storage.local.get(STORAGE_KEYS.PREFERENCES);
  const stored = res[STORAGE_KEYS.PREFERENCES] as Partial<UserPreferences> | undefined;
  return { ...DEFAULT_PREFERENCES, ...stored };
}

export async function setPreferences(patch: Partial<UserPreferences>): Promise<UserPreferences> {
  const current = await getPreferences();
  const next = { ...current, ...patch };
  await chrome.storage.local.set({ [STORAGE_KEYS.PREFERENCES]: next });
  return next;
}

export async function setPrintPayload(payload: PrintPayload): Promise<void> {
  await chrome.storage.local.set({ [STORAGE_KEYS.PRINT_PAYLOAD]: payload });
}

export async function getPrintPayload(): Promise<PrintPayload | null> {
  const res = await chrome.storage.local.get(STORAGE_KEYS.PRINT_PAYLOAD);
  return (res[STORAGE_KEYS.PRINT_PAYLOAD] as PrintPayload | undefined) ?? null;
}

export async function getOrCreateInstanceName(): Promise<string> {
  const res = await chrome.storage.local.get(STORAGE_KEYS.INSTANCE_NAME);
  const existing = res[STORAGE_KEYS.INSTANCE_NAME] as string | undefined;
  if (existing) return existing;
  const created = `chatvault-chrome-${Math.random().toString(36).slice(2, 10)}`;
  await chrome.storage.local.set({ [STORAGE_KEYS.INSTANCE_NAME]: created });
  return created;
}
