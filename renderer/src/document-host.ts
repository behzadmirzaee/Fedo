// What opening, saving and exporting need from the rest of the app.
import type { GroupId } from './ids.js';
import type { FetchedText, TelegramDoc } from './telegram-open.js';
import type { NewTabOptions, Settings, SplitState, Tab, TabGroup } from './types.js';

export interface DocumentHost {
  settings: () => Settings;
  update: (patch: Partial<Settings>) => void;
  /** after a change made in `settings()` itself */
  persistSettings: () => void;
  /** null until the main process has answered */
  appInfo: () => FedoAppInfo | null;
  openTelegramSettings: () => void;

  tabs: () => readonly Tab[];
  active: () => Tab | undefined;
  newTab: (options: NewTabOptions) => Promise<Tab>;
  /** `moved`: its text lives on in another tab */
  closeTab: (t: Tab, options?: { moved?: boolean }) => Promise<boolean>;
  activateTab: (id: Tab['id']) => void;
  /** moves a tab to this place among the tabs */
  placeTab: (t: Tab, index: number) => void;
  /** the same tabs, in this order */
  orderTabs: (list: readonly Tab[]) => void;
  groups: () => Map<GroupId, TabGroup>;
  /** puts the tabs of each group next to each other, and drops empty groups */
  normalizeGroups: () => void;
  split: () => SplitState | null;
  setSplit: (split: SplitState) => void;
  setMode: (t: Tab, mode: string) => void;
  setLocked: (t: Tab, on: boolean, silent?: boolean) => void;
  tabDir: (t: Tab) => string;
  tabAlign: (t: Tab) => string;
  /** after its `align` changed */
  applyTabDir: (t: Tab) => void;
  /** the caret and the scroll go back to where they were in this document */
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
  /** keeps the title and the direction of a document without a file */
  saveTabMeta: (t: Tab) => void;
  /** the document is in Telegram under this id; `fetched`: it was opened from there; `version`: of Fedo's copy, when read from it */
  linkToTelegram: (t: Tab, id: string, fetched: boolean, light?: boolean, version?: string) => void;
  /** opens a document whose only copy is in Telegram, with its text */
  openFetched: (doc: Pick<TelegramDoc, 'id' | 'name'>, text: FetchedText) => Promise<Tab | null>;
  saveSession: () => void;
  saveSessionSoon: () => void;
  /** the document was opened or saved; `former`: the address it does not have any more */
  addRecent: (t: Tab, former?: string) => void;
  renderRecent: () => Promise<void>;

  renderTabs: () => void;
  updateTitle: () => void;
  updateStatus: (message: string, quiet?: boolean) => void;
  /** draws the history panel again, if it is open */
  refreshHistory: () => void;
}
