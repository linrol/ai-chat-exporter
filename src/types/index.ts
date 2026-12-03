export type PlatformId = 'chatgpt' | 'claude' | 'gemini';

export type MessageRole = 'user' | 'assistant' | 'system';

export interface MessageTurn {
  id: string;
  role: MessageRole;
  /** Rich Markdown representation preserving code blocks, tables, headings, lists, LaTeX */
  markdown: string;
  /** Optional raw sanitized HTML for richer rendering when needed */
  html?: string;
  /** Optional ISO timestamp if available on the platform */
  timestamp?: string;
  /** Optional model badge/name if detectable */
  model?: string;
}

export interface Conversation {
  id: string;
  platform: PlatformId;
  title: string;
  url: string;
  /** ISO string of extraction/export time */
  exportedAt: string;
  /** Optional ISO string of original chat timestamp */
  createdAt?: string;
  turns: MessageTurn[];
  metadata?: {
    turnCount: number;
    wordCount: number;
    extractionMethod: 'api' | 'dom' | 'hybrid';
  };
}

export type ExportFormat =
  | 'markdown'
  | 'text'
  | 'json'
  | 'copy-markdown'
  | 'pdf'
  | 'html'
  | 'obsidian';

export interface ExportFormatMeta {
  id: ExportFormat;
  label: string;
  shortLabel: string;
  extension?: string;
  mimeType?: string;
  proOnly: boolean;
  description: string;
}

export interface Folder {
  id: string;
  name: string;
  color: string;
  createdAt: string;
}

export interface SavedChat {
  id: string;
  platform: PlatformId;
  title: string;
  url: string;
  folderId: string | null;
  tags: string[];
  notes: string;
  savedAt: string;
  updatedAt: string;
  /** Cached excerpt for fast search & preview */
  excerpt: string;
  turnCount: number;
  /** Full cached conversation so users can re-export offline at any time */
  conversation: Conversation;
}

export interface LicenseState {
  isPro: boolean;
  licenseKey: string | null;
  instanceId: string | null;
  instanceName: string | null;
  status: 'inactive' | 'active' | 'expired' | 'invalid' | 'dev';
  validatedAt: string | null;
  expiresAt: string | null;
  productId?: string | null;
  message?: string;
}

export interface UserPreferences {
  showFloatingWidget: boolean;
  includeTimestamps: boolean;
  includeMetadataHeader: boolean;
  obsidianTagsPrefix: string;
  defaultFolderId: string | null;
}

export interface PrintPayload {
  conversation: Conversation;
  options: {
    includeTimestamps: boolean;
    includeHeader: boolean;
    includeFooter: boolean;
    theme: 'light' | 'sepia';
  };
  createdAt: string;
}

/** Messages passed between Popup, Content Script, and Background Service Worker */
export type RuntimeMessage =
  | { type: 'EXTRACT_CONVERSATION' }
  | { type: 'GET_PAGE_INFO' }
  | { type: 'OPEN_PRINT_VIEW'; payload: PrintPayload }
  | { type: 'GET_LICENSE_STATE' }
  | { type: 'ACTIVATE_LICENSE'; licenseKey: string }
  | { type: 'VALIDATE_LICENSE'; force?: boolean }
  | { type: 'DEACTIVATE_LICENSE' }
  | { type: 'SAVE_CURRENT_CHAT'; conversation: Conversation; folderId?: string | null; tags?: string[] }
  | { type: 'OPEN_POPUP_PRO_MODAL' };

export interface ExtractionResponse {
  ok: boolean;
  conversation?: Conversation;
  error?: string;
}

export interface PageInfoResponse {
  ok: boolean;
  supported: boolean;
  platform?: PlatformId;
  title?: string;
  url?: string;
  turnCount?: number;
}
