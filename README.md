# ChatVault — AI Chat Exporter & Organizer (Chrome Extension MV3)

**ChatVault** is a 100% local-first Chrome Extension (Manifest V3) for **ChatGPT**, **Claude**, and **Gemini**. Export any AI conversation cleanly—preserving code blocks with language tags, GFM tables, headings, nested lists, and LaTeX math—and organize your saved chats locally with folders, tags, and offline full-text search.

- **Chrome Web Store:** [Install ChatVault on Chrome Web Store](https://chromewebstore.google.com/detail/caipjnojbjjfclhojlklgmjbemcailob) (works on Chrome, Edge, Brave, Arc)
- **Homepage:** `https://linrol.github.io/ai-chat-exporter/`
- **Privacy Policy:** `https://linrol.github.io/ai-chat-exporter/privacy.html`
- **Architecture:** Zero backend, zero chat cloud uploads. All exports & saved libraries live in `chrome.storage.local`.

---

## Features

| Capability | Free | Pro (Creem License) |
| --- | :---: | :---: |
| ChatGPT (`chatgpt.com`), Claude (`claude.ai`), Gemini (`gemini.google.com`) | ✅ | ✅ |
| Unobtrusive Shadow DOM floating widget + Popup UI | ✅ | ✅ |
| Markdown (`.md`) & One-Click Copy Markdown | ✅ | ✅ |
| Plain Text (`.txt`) & Structured JSON (`.json`) | ✅ | ✅ |
| Print-Ready Styled PDF (custom header/footer, themes, syntax blocks) | — | ✅ |
| Self-Contained Styled HTML (`.html`) with offline dark/light toggle | — | ✅ |
| Obsidian Note (`.md`) with YAML frontmatter, tags & callouts | — | ✅ |
| Saved Chat Folders | Up to 2 | Unlimited |
| Custom Tags & Full-Text Local Search across saved chats | — | ✅ |

---

## Quick Start & Build

### 1. Install dependencies & build

```bash
cd /Users/linrol/.gemini/antigravity/scratch/ai-chat-exporter
npm install
npm test
npm run build
```

`npm run build` automatically:
1. Generates crisp PNG icons (`16`, `48`, `128`) and `icon.svg` into `public/icons/`.
2. Runs strict TypeScript checking (`tsc --noEmit`).
3. Bundles the Popup (`popup.html`), Print Studio (`print.html`), and MV3 Service Worker (`background.js`).
4. Bundles the Content Script (`content.js`) as a single self-contained IIFE with zero module-import errors.

### 2. Load unpacked into Chrome

1. Open `chrome://extensions` in Google Chrome (or Brave/Arc/Edge).
2. Enable **Developer mode** (top-right toggle).
3. Click **Load unpacked** and select the `dist/` folder inside this project.
4. Open a conversation on `https://chatgpt.com`, `https://claude.ai`, or `https://gemini.google.com`.
5. Use either the floating **Export** button (bottom-right) or click the **ChatVault** toolbar icon.

### 3. Test Pro Features Locally (Before Wiring Live Creem Keys)

1. Click the **ChatVault** extension icon → click **Free · Upgrade** in the top-right header.
2. Click **Use key** next to `DEV-PRO-TEST-2026` (or paste `DEV-PRO-TEST-2026`) → click **Activate**.
3. All Pro exports (Styled PDF, Styled HTML, Obsidian Markdown) and unlimited folders/tags/search unlock immediately.

---

## Connecting Your Live Creem Product & Cloudflare Worker Proxy

ChatVault is pre-wired to use your deployed Cloudflare Worker Creem license proxy so **no Creem secret API key ever ships inside the Chrome extension**:

- **Proxy Base URL:** `https://mac-license.linrol.workers.dev`
- **Endpoints called from `src/background/service-worker.ts`:**
  - `POST https://mac-license.linrol.workers.dev/activate` with `{ key, instance_name }`
  - `POST https://mac-license.linrol.workers.dev/validate` with `{ key, instance_id }`
- **Manifest host permission:** `"https://mac-license.linrol.workers.dev/*"` is already configured in `public/manifest.json` (zero CORS issues).

### Go-Live Checklist (`src/config.ts`)

Open `src/config.ts` and update these three fields before packaging for the Chrome Web Store:

```ts
CREEM_CHECKOUT_URL: 'https://www.creem.io/payment/prod_YOUR_CHATVAULT_PRODUCT',
EXPECTED_PRODUCT_ID: 'prod_YOUR_CHATVAULT_PRODUCT', // Prevents keys from other apps (e.g. SwaprTrans) unlocking ChatVault
ALLOW_DEV_TEST_KEY: false, // Disable DEV-PRO-TEST-2026 in production builds
```

Then rebuild and zip `dist/` for Chrome Web Store upload:

```bash
npm run build
cd dist && zip -r ../chatvault-v1.0.0.zip .
```

---

## Project Structure

```text
├── public/
│   ├── manifest.json             # Chrome Extension Manifest V3
│   └── icons/                    # Generated 16/48/128 PNG + SVG icons
├── popup.html                    # Extension Popup (Export + Saved Library + Pro Modal)
├── print.html                    # Pro Print-Ready PDF Studio
├── scripts/
│   └── generate-icons.mjs        # Pure Node.js supersampled PNG icon generator
├── src/
│   ├── config.ts                 # Creem proxy URL, checkout URL, product guard, limits
│   ├── types/index.ts            # Shared TypeScript interfaces
│   ├── adapters/                 # Modular platform extractors (ChatGPT, Claude, Gemini)
│   │   ├── domToMarkdown.ts      # HTML -> GFM Markdown (code, tables, lists, LaTeX)
│   │   ├── chatgpt.ts
│   │   ├── claude.ts
│   │   ├── gemini.ts
│   │   └── index.ts
│   ├── exporters/                # Markdown, Obsidian, Text, JSON, Styled HTML, PDF trigger
│   ├── lib/
│   │   ├── storage.ts            # Local folders, tags, saved chats & full-text search
│   │   └── creem.ts              # Creem Cloudflare Worker proxy license client
│   ├── background/service-worker.ts
│   ├── content/
│   │   ├── content.ts
│   │   └── widget.ts             # Shadow DOM floating export widget
│   ├── popup/
│   └── print/
└── tests/core.test.ts            # Vitest unit tests (adapters, exporters, Creem, limits)
```
