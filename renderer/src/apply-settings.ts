// Puts the settings to work on everything that is open.
import { markHiddenItems } from './bar-items.js';
import { DEFAULTS } from './default-settings.js';
import { getView } from './editor.js';
import type { PageLook } from './page-look.js';
import type { SettingsNews } from './shared-settings.js';
import { THEMES } from './theme-catalog.js';
import { closeTranslate } from './translate.js';
import type { Settings, Tab } from './types.js';
import { typingOpts } from './typing.js';

const api = window.api;

export interface ApplySettingsHost extends Pick<PageLook, 'applyTheme' | 'loadCustomThemes'> {
  settings: Settings;
  tabs: () => readonly Tab[];
  applyTabDir: (t: Tab) => void;
  renderTabs: () => void;
  applySidebar: () => void;
  updateStatus: () => void;
  /** the assistant's name and icon in the bars */
  paintBrand: () => void;
  /** draws the assistant's marks in the documents again */
  refreshAiViews: () => void;
  /** the «recent» list changed: draws it again where it is on the screen */
  recentChanged: () => void;
}

export interface SettingsApplier {
  applyAll(): void;
  applySpell(t: Tab): void;
  showSettings(changed: string[]): void;
  showSettingsNews(news: SettingsNews): Promise<void>;
}

export function createSettingsApplier(host: ApplySettingsHost): SettingsApplier {
  const { settings } = host;
  function applySpell(t: Tab): void {
    const v = settings.spellcheck ? 'true' : 'false';
    try { getView(t.crepe).dom.setAttribute('spellcheck', v); } catch {}
    if (t.cm) t.cm.contentDOM.setAttribute('spellcheck', v);
  }
  function applyAll(): void {
    host.applyTheme();
    for (const t of host.tabs()) host.applyTabDir(t);
    document.documentElement.setAttribute('spellcheck', settings.spellcheck ? 'true' : 'false');
    for (const t of host.tabs()) applySpell(t);
    api.setSpellcheck(!!settings.spellcheck);
    api.setLogo(settings.logo);
    markHiddenItems();
    document.body.classList.toggle('no-ext-color', settings.extColor === false);
    document.body.classList.toggle('no-ext-image', settings.extImage === false);
    document.body.classList.toggle('img-soft', settings.imgFrame !== false);
    document.body.classList.toggle('no-ext-translate', settings.extTranslate === false);
    document.body.classList.toggle('no-ext-google', settings.extGoogle === false);
    if (settings.extTranslate === false) closeTranslate();
    const lc = settings.lastColor || DEFAULTS.lastColor;
    document.documentElement.style.setProperty('--nv-last-color', lc.bg || lc.color || '#D93A3A');
    if (api.updateConfig) api.updateConfig({ auto: settings.updateAuto !== false, download: !!settings.updateDownload, installOnQuit: settings.updateInstallOnQuit !== false, beta: !!settings.updateBeta });
    Object.assign(typingOpts, { autoPair: settings.autoPair !== false, pasteLink: settings.pasteLink !== false, plainAfterPaste: settings.plainAfterPaste !== false });
    host.applySidebar();
    host.updateStatus();
  }
  function showSettings(changed: string[]): void {
    applyAll();
    if (['aiName', 'aiIcon', 'aiIconCustom', 'aiChar', 'aiCharFace', 'aiCharFull', 'aiEnabled', 'aiShowName'].some((k) => changed.includes(k))) { host.paintBrand(); host.renderTabs(); host.refreshAiViews(); }
    if (changed.includes('aiMarks')) host.refreshAiViews();
  }
  async function showSettingsNews({ taken, toShow }: SettingsNews): Promise<void> {
    if (taken.includes('recent')) host.recentChanged();
    if (!toShow.length) return;
    if (toShow.includes('theme') && !THEMES.some((th) => th.id === settings.theme)) await host.loadCustomThemes().catch(() => {});
    showSettings(toShow);
  }
  return { applyAll, applySpell, showSettings, showSettingsNews };
}
