import type { ExportFormatMeta } from './types';

/**
 * ChatVault Configuration & Creem Monetization Settings.
 *
 * License verification routes through your Cloudflare Worker Creem proxy so
 * NO Creem secret API key is ever shipped inside the Chrome extension.
 *
 * Before publishing to the Chrome Web Store:
 * 1. Create your ChatVault Pro product in Creem (https://creem.io) with License Keys enabled.
 * 2. Set CREEM_CHECKOUT_URL to your Creem payment link.
 * 3. Set EXPECTED_PRODUCT_ID to your ChatVault Creem product ID (e.g., "prod_xxx")
 *    so license keys from other apps (like SwaprTrans) cannot cross-unlock ChatVault.
 * 4. Set ALLOW_DEV_TEST_KEY = false for production builds.
 */
export const APP_CONFIG = {
  APP_NAME: 'ChatVault',
  VERSION: '1.0.0',
  HOMEPAGE_URL: 'https://export.linrol.eu.org',
  PRIVACY_POLICY_URL: 'https://export.linrol.eu.org/privacy',

  // Live Cloudflare Worker Creem License Proxy (holds Creem API key securely server-side)
  // Exposes POST /activate { key, instance_name } and POST /validate { key, instance_id }
  CREEM_PROXY_BASE_URL: 'https://mac-license.linrol.workers.dev',

  // Creem Checkout URL (replace with your live ChatVault Pro checkout link)
  CREEM_CHECKOUT_URL: 'https://www.creem.io/payment/prod_REPLACE_WITH_CHATVAULT_PRODUCT',

  // Optional Creem Product ID guard:
  // When non-empty, license activation/validation requires the returned product ID to match,
  // preventing cross-product unlocks from other products sharing the same Creem account/proxy.
  EXPECTED_PRODUCT_ID: '',

  // Local development test key so you can test Pro features immediately before wiring Creem
  ALLOW_DEV_TEST_KEY: true,
  DEV_TEST_LICENSE_KEYS: ['DEV-PRO-TEST-2026'],

  // Re-validate active Creem licenses every 24 hours
  LICENSE_REVALIDATE_INTERVAL_MS: 24 * 60 * 60 * 1000,

  // Free tier limits
  FREE_TIER: {
    MAX_FOLDERS: 2,
  },
} as const;

export const EXPORT_FORMATS: ExportFormatMeta[] = [
  {
    id: 'markdown',
    label: 'Markdown (.md)',
    shortLabel: 'Markdown',
    extension: 'md',
    mimeType: 'text/markdown;charset=utf-8',
    proOnly: false,
    description: 'Clean GFM Markdown with code blocks, tables & LaTeX',
  },
  {
    id: 'copy-markdown',
    label: 'Copy Markdown',
    shortLabel: 'Copy MD',
    proOnly: false,
    description: 'One-click copy formatted Markdown to clipboard',
  },
  {
    id: 'text',
    label: 'Plain Text (.txt)',
    shortLabel: 'Plain Text',
    extension: 'txt',
    mimeType: 'text/plain;charset=utf-8',
    proOnly: false,
    description: 'Universal clean plain-text transcript',
  },
  {
    id: 'json',
    label: 'JSON (.json)',
    shortLabel: 'JSON',
    extension: 'json',
    mimeType: 'application/json;charset=utf-8',
    proOnly: false,
    description: 'Structured turns & metadata for developers & pipelines',
  },
  {
    id: 'pdf',
    label: 'Print-Ready PDF',
    shortLabel: 'Styled PDF',
    extension: 'pdf',
    proOnly: true,
    description: 'Editorial print view with syntax styling & custom headers',
  },
  {
    id: 'html',
    label: 'Styled HTML (.html)',
    shortLabel: 'Styled HTML',
    extension: 'html',
    mimeType: 'text/html;charset=utf-8',
    proOnly: true,
    description: 'Self-contained offline web archive with dark/light toggle',
  },
  {
    id: 'obsidian',
    label: 'Obsidian Note (.md)',
    shortLabel: 'Obsidian',
    extension: 'md',
    mimeType: 'text/markdown;charset=utf-8',
    proOnly: true,
    description: 'YAML frontmatter, tags, source URL & callout blocks',
  },
];

export const FOLDER_COLORS = [
  '#4F46E5', // Indigo
  '#7C3AED', // Violet
  '#0EA5E9', // Sky
  '#10B981', // Emerald
  '#F59E0B', // Amber
  '#EF4444', // Rose
  '#EC4899', // Pink
  '#64748B', // Slate
] as const;

export const PLATFORM_LABELS = {
  chatgpt: { name: 'ChatGPT', badgeBg: '#10A37F', textColor: '#FFFFFF' },
  claude: { name: 'Claude', badgeBg: '#D97757', textColor: '#FFFFFF' },
  gemini: { name: 'Gemini', badgeBg: '#4285F4', textColor: '#FFFFFF' },
} as const;
