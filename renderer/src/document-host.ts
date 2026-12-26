// What opening, saving and exporting need from the rest of the app.
import type { NewTabOptions, Settings, Tab } from './types.js';

export interface DocumentHost {
  settings: () => Settings;
  update: (patch: Partial<Settings>) => void;
  /** null until the main process has answered */
  appInfo: () => FedoAppInfo | null;
  openTelegramSettings: () => void;

  tabs: () => readonly Tab[];
  active: () => Tab | undefined;
  newTab: (options: NewTabOptions) => Promise<Tab>;
  /** `moved`: its text lives on in another tab */
  closeTab: (t: Tab, options?: { moved?: boolean }) => Promise<boolean>;
  activateTab: (id: Tab['id']) => void;
  setMode: (t: Tab, mode: string) => void;
  setLocked: (t: Tab, on: boolean, silent?: boolean) => void;
  tabDir: (t: Tab) => string;
  tabAlign: (t: Tab) => string;
  /** the caret and the scroll go back to where they were in this file */
  restorePos: (t: Tab) => void;

  /** takes in what was typed a moment ago and not reported yet */
  catchUp: (t: Tab) => void;
  contentChanged: (t: Tab, md: string) => void;
  setContent: (t: Tab, md: string, options?: { asSaved?: boolean }) => void;

  writeDraft: (t: Tab) => Promise<void>;
  scheduleDraft: (t: Tab) => void;
  dropDraft: (t: Tab) => void;
  /** the changes this file's tab was closed with come back */
  bringChangesBack: (t: Tab) => Promise<void>;
  saveTabMeta: (t: Tab) => void;
  saveSession: () => void;
  saveSessionSoon: () => void;
  addRecent: (path: string) => void;

  renderTabs: () => void;
  updateTitle: () => void;
  updateStatus: (message: string, quiet?: boolean) => void;
  /** draws the history panel again, if it is open */
  refreshHistory: () => void;
}
