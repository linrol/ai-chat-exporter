import { extractConversationFromDocument } from '../adapters';
import { APP_CONFIG, EXPORT_FORMATS } from '../config';
import { executeExport } from '../exporters';
import { getLicenseState, getPreferences, setPreferences } from '../lib/storage';
import type { ExportFormat, LicenseState } from '../types';

const HOST_ID = 'chatvault-floating-root';

const WIDGET_STYLES = `
  :host {
    all: initial;
    position: fixed;
    right: 20px;
    bottom: 88px;
    z-index: 2147483640;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
  }
  * { box-sizing: border-box; }
  .cv-wrap {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 10px;
  }
  .cv-fab {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 8px 13px;
    border-radius: 999px;
    border: 1px solid rgba(99, 102, 241, 0.35);
    background: linear-gradient(135deg, #4f46e5, #7c3aed);
    color: #ffffff;
    font-size: 12.5px;
    font-weight: 600;
    cursor: pointer;
    box-shadow: 0 8px 24px rgba(79, 70, 229, 0.32);
    transition: transform 0.15s ease, box-shadow 0.15s ease, opacity 0.15s ease;
    user-select: none;
  }
  .cv-fab:hover {
    transform: translateY(-1px);
    box-shadow: 0 10px 28px rgba(79, 70, 229, 0.42);
  }
  .cv-fab svg {
    width: 15px;
    height: 15px;
    flex-shrink: 0;
  }
  .cv-panel {
    width: 268px;
    background: #0f172a;
    color: #f8fafc;
    border: 1px solid #334155;
    border-radius: 14px;
    box-shadow: 0 18px 48px rgba(2, 6, 23, 0.55);
    overflow: hidden;
    display: none;
  }
  .cv-panel.open {
    display: block;
    animation: cvFadeUp 0.14s ease-out;
  }
  @keyframes cvFadeUp {
    from { opacity: 0; transform: translateY(6px); }
    to { opacity: 1; transform: translateY(0); }
  }
  .cv-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 11px 13px;
    border-bottom: 1px solid #1e293b;
    background: #111827;
  }
  .cv-brand {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 13px;
    font-weight: 700;
    letter-spacing: -0.01em;
  }
  .cv-tier {
    font-size: 10px;
    font-weight: 700;
    padding: 2px 6px;
    border-radius: 999px;
    background: #1e293b;
    color: #94a3b8;
    text-transform: uppercase;
  }
  .cv-tier.pro {
    background: rgba(16, 185, 129, 0.18);
    color: #34d399;
  }
  .cv-head-actions {
    display: flex;
    gap: 4px;
  }
  .cv-icon-btn {
    border: none;
    background: transparent;
    color: #94a3b8;
    cursor: pointer;
    padding: 3px 6px;
    border-radius: 6px;
    font-size: 12px;
  }
  .cv-icon-btn:hover {
    background: #1e293b;
    color: #f8fafc;
  }
  .cv-section {
    padding: 10px 11px;
  }
  .cv-save-btn {
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 8px 10px;
    border-radius: 9px;
    border: 1px solid #334155;
    background: #1e293b;
    color: #f8fafc;
    font-size: 12.5px;
    font-weight: 600;
    cursor: pointer;
    margin-bottom: 9px;
    transition: background 0.12s ease;
  }
  .cv-save-btn:hover {
    background: #273549;
  }
  .cv-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
  }
  .cv-btn {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
    padding: 8px 9px;
    border-radius: 8px;
    border: 1px solid #1e293b;
    background: #172033;
    color: #e2e8f0;
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
    text-align: left;
    transition: border-color 0.12s ease, background 0.12s ease;
  }
  .cv-btn:hover {
    background: #1e293b;
    border-color: #4f46e5;
  }
  .cv-pro-tag {
    font-size: 9px;
    font-weight: 700;
    padding: 1px 5px;
    border-radius: 4px;
    background: linear-gradient(135deg, #4f46e5, #7c3aed);
    color: #ffffff;
    letter-spacing: 0.03em;
  }
  .cv-status {
    margin-top: 8px;
    font-size: 11.5px;
    color: #94a3b8;
    min-height: 16px;
    text-align: center;
  }
  .cv-status.ok { color: #34d399; }
  .cv-status.err { color: #f87171; }
  .cv-pro-prompt {
    display: none;
    margin-top: 9px;
    padding: 9px;
    border-radius: 9px;
    background: rgba(79, 70, 229, 0.14);
    border: 1px solid rgba(129, 140, 248, 0.35);
    font-size: 11.5px;
    color: #e0e7ff;
  }
  .cv-pro-prompt.show { display: block; }
  .cv-pro-prompt p { margin: 0 0 7px; line-height: 1.45; }
  .cv-pro-actions {
    display: flex;
    gap: 6px;
  }
  .cv-pro-link {
    flex: 1;
    display: inline-flex;
    justify-content: center;
    align-items: center;
    padding: 6px 8px;
    border-radius: 7px;
    background: #4f46e5;
    color: #ffffff;
    text-decoration: none;
    font-weight: 600;
    font-size: 11.5px;
  }
  .cv-pro-dismiss {
    padding: 6px 8px;
    border-radius: 7px;
    border: 1px solid #475569;
    background: transparent;
    color: #cbd5e1;
    cursor: pointer;
    font-size: 11px;
  }
`;

export class FloatingExportWidget {
  private host: HTMLElement | null = null;
  private shadow: ShadowRoot | null = null;
  private isOpen = false;
  private license: LicenseState = {
    isPro: false,
    licenseKey: null,
    instanceId: null,
    instanceName: null,
    status: 'inactive',
    validatedAt: null,
    expiresAt: null,
  };

  async mount(): Promise<void> {
    const prefs = await getPreferences();
    if (!prefs.showFloatingWidget) {
      this.unmount();
      return;
    }

    this.license = await getLicenseState();
    if (document.getElementById(HOST_ID)) {
      this.render();
      return;
    }

    const host = document.createElement('div');
    host.id = HOST_ID;
    const shadow = host.attachShadow({ mode: 'open' });
    this.host = host;
    this.shadow = shadow;

    document.body.appendChild(host);
    this.render();
  }

  unmount(): void {
    const existing = this.host || document.getElementById(HOST_ID);
    existing?.remove();
    this.host = null;
    this.shadow = null;
    this.isOpen = false;
  }

  async refreshState(): Promise<void> {
    const prefs = await getPreferences();
    if (!prefs.showFloatingWidget) {
      this.unmount();
      return;
    }
    this.license = await getLicenseState();
    if (!this.host) {
      await this.mount();
    } else {
      this.render();
    }
  }

  private setStatus(text: string, tone: 'neutral' | 'ok' | 'err' = 'neutral'): void {
    const el = this.shadow?.querySelector('.cv-status');
    if (!el) return;
    el.textContent = text;
    el.className = `cv-status ${tone === 'neutral' ? '' : tone}`;
  }

  private showProPrompt(featureLabel: string): void {
    const box = this.shadow?.querySelector('.cv-pro-prompt');
    const msg = this.shadow?.querySelector('.cv-pro-msg');
    if (box && msg) {
      msg.textContent = `${featureLabel} is a ChatVault Pro feature. Upgrade or enter your license key in the extension popup.`;
      box.classList.add('show');
    }
  }

  private async handleExport(format: ExportFormat): Promise<void> {
    const meta = EXPORT_FORMATS.find((f) => f.id === format);
    if (!meta) return;

    if (meta.proOnly && !this.license.isPro) {
      this.showProPrompt(meta.label);
      return;
    }

    this.setStatus('Extracting chat...', 'neutral');
    try {
      const prefs = await getPreferences();
      const conversation = await extractConversationFromDocument(document, window.location.href);
      const res = await executeExport(conversation, format, {
        includeMetadataHeader: prefs.includeMetadataHeader,
        includeTimestamps: prefs.includeTimestamps,
      });
      this.setStatus(res.message, 'ok');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Export failed';
      this.setStatus(msg, 'err');
    }
  }

  private async handleQuickSave(): Promise<void> {
    this.setStatus('Saving to library...', 'neutral');
    try {
      const conversation = await extractConversationFromDocument(document, window.location.href);
      const res = (await chrome.runtime.sendMessage({
        type: 'SAVE_CURRENT_CHAT',
        conversation,
      })) as { ok: boolean; error?: string };

      if (!res?.ok) {
        throw new Error(res?.error || 'Could not save chat');
      }
      this.setStatus(`Saved "${conversation.title.slice(0, 28)}"`, 'ok');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Save failed';
      this.setStatus(msg, 'err');
    }
  }

  private render(): void {
    if (!this.shadow) return;

    const buttonsHtml = EXPORT_FORMATS.map((fmt) => {
      const proBadge = fmt.proOnly && !this.license.isPro ? '<span class="cv-pro-tag">PRO</span>' : '';
      return `<button type="button" class="cv-btn" data-format="${fmt.id}" title="${fmt.description}">
        <span>${fmt.shortLabel}</span>${proBadge}
      </button>`;
    }).join('');

    const tierLabel = this.license.isPro ? 'PRO' : 'FREE';
    const tierClass = this.license.isPro ? 'cv-tier pro' : 'cv-tier';

    this.shadow.innerHTML = `
      <style>${WIDGET_STYLES}</style>
      <div class="cv-wrap">
        <div class="cv-panel ${this.isOpen ? 'open' : ''}">
          <div class="cv-head">
            <div class="cv-brand">
              <span>ChatVault</span>
              <span class="${tierClass}">${tierLabel}</span>
            </div>
            <div class="cv-head-actions">
              <button type="button" class="cv-icon-btn" data-action="hide" title="Hide floating button">Hide</button>
              <button type="button" class="cv-icon-btn" data-action="close" title="Close">✕</button>
            </div>
          </div>
          <div class="cv-section">
            <button type="button" class="cv-save-btn" data-action="save">
              ★ Save Chat to Local Library
            </button>
            <div class="cv-grid">${buttonsHtml}</div>
            <div class="cv-pro-prompt">
              <p class="cv-pro-msg"></p>
              <div class="cv-pro-actions">
                <a class="cv-pro-link" href="${APP_CONFIG.CREEM_CHECKOUT_URL}" target="_blank" rel="noopener noreferrer">Upgrade to Pro ↗</a>
                <button type="button" class="cv-pro-dismiss" data-action="dismiss-pro">Later</button>
              </div>
            </div>
            <div class="cv-status">100% local · zero cloud upload</div>
          </div>
        </div>
        <button type="button" class="cv-fab" data-action="toggle" aria-label="Open ChatVault Export Menu">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 3v12"/>
            <path d="m7 10 5 5 5-5"/>
            <path d="M5 20h14"/>
          </svg>
          <span>Export</span>
        </button>
      </div>
    `;

    this.shadow.querySelector('[data-action="toggle"]')?.addEventListener('click', () => {
      this.isOpen = !this.isOpen;
      this.shadow?.querySelector('.cv-panel')?.classList.toggle('open', this.isOpen);
    });

    this.shadow.querySelector('[data-action="close"]')?.addEventListener('click', () => {
      this.isOpen = false;
      this.shadow?.querySelector('.cv-panel')?.classList.remove('open');
    });

    this.shadow.querySelector('[data-action="hide"]')?.addEventListener('click', async () => {
      await setPreferences({ showFloatingWidget: false });
      this.unmount();
    });

    this.shadow.querySelector('[data-action="save"]')?.addEventListener('click', () => {
      void this.handleQuickSave();
    });

    this.shadow.querySelector('[data-action="dismiss-pro"]')?.addEventListener('click', () => {
      this.shadow?.querySelector('.cv-pro-prompt')?.classList.remove('show');
    });

    this.shadow.querySelectorAll<HTMLButtonElement>('[data-format]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const fmt = btn.dataset.format as ExportFormat;
        void this.handleExport(fmt);
      });
    });
  }
}
