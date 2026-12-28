// The settings of this window, and keeping them in step with the file and the other windows (#125).
import { DEFAULTS } from './default-settings.js';
import { widthInLetters } from './page-width-upgrade.js';
import { SettingsSync } from './settings-sync.js';
import type { Settings } from './types.js';

const api = window.api;

/** the settings another window changed: all of them, and those that show on the screen */
export type SettingsNews = ReturnType<SettingsSync['take']>;

export interface SharedSettings {
  /** always the same object: what changes is in it */
  settings: Settings;
  /** reads the file and starts listening to the other windows; gives what the file held */
  loadSettings(): Promise<Record<string, unknown>>;
  /** changes them, keeps them and shows them */
  updateSettings(patch: Partial<Settings>): void;
  /** after a change made in `settings` itself: goes to the file in a moment */
  persistSettings(): void;
  /** the same, right now */
  sendSettings(): Promise<void>;
}

export interface SettingsScreen {
  show: (changed: string[]) => void;
  /** another window changed them */
  showNews: (news: SettingsNews) => void;
}

/** nobody has answered a first-run question here yet */
export const isNewInstall = (disk: Record<string, unknown>): boolean => !disk.langChosen && !disk.logoChosen && !disk.welcomed;

export function createSharedSettings(screen: SettingsScreen): SharedSettings {
  const settings: Settings = { ...DEFAULTS };
  let sync = new SettingsSync({}, DEFAULTS);
  let persistT = 0;
  async function loadSettings(): Promise<Record<string, unknown>> {
    const disk = (await api.getSettings()) ?? {};
    Object.assign(settings, disk);
    // from before the smart width: the page, and the person's own defaults, stay as wide as they were
    if (disk.smartWidth === undefined && !isNewInstall(disk)) Object.assign(settings, { smartWidth: false, userDefaults: { ...settings.userDefaults, smartWidth: false } });
    if (disk.classicLetters === undefined && !isNewInstall(disk)) Object.assign(settings, widthInLetters(disk, settings));
    sync = new SettingsSync(disk, DEFAULTS);
    api.onSettingsChanged((news) => { screen.showNews(sync.take(settings, news)); });
    return disk;
  }
  /** only what this window changed: other windows have their own copy of the settings */
  function sendSettings(): Promise<void> {
    clearTimeout(persistT);
    return sync.send(settings, (change) => api.changeSettings(change));
  }
  function persistSettings(): void {
    clearTimeout(persistT);
    persistT = window.setTimeout(() => { sendSettings().catch(() => {}); }, 300);
  }
  function updateSettings(patch: Partial<Settings>): void {
    Object.assign(settings, patch);
    persistSettings();
    screen.show(Object.keys(patch));
  }
  return { settings, loadSettings, updateSettings, persistSettings, sendSettings };
}
