// Shapes shared by several modules. Types only: nothing here ends up in the bundle.
import type { SavedRoom } from './block-room.js';
import type { SaveMemory, SavePlace } from './save-memory.js';
import type { Crepe } from '@milkdown/crepe';
import type { EditorView } from '@codemirror/view';
import type { DEFAULTS } from './default-settings.js';
import type { DraftId, GroupId, TabId } from './ids.js';

export interface RecentFile {
  /** its file; `telegramAddress` for a document in Telegram alone */
  path: string;
  time: number;
  /** of a document in Telegram alone */
  name?: string;
}

/** a document whose tab was closed with unsaved work */
export interface Shelved {
  id: DraftId;
  name: string;
  /** the file its changes belong to; null when it has none */
  path: string | null;
  telegramId: string | undefined;
  /** it was opened from there or saved there, not only sent along as a draft */
  fromTelegram: boolean;
  closedAt: number;
}

export interface DraftMeta {
  align?: string | null;
  title?: string | null;
}

/** every setting: the ones with a default, plus those that exist only once the person has used a feature */
export type Settings = Omit<typeof DEFAULTS, 'recent' | 'hiddenItems' | 'locked' | 'positions' | 'blockWidths' | 'saveMemory' | 'userDefaults' | 'folder' | 'lastColor' | 'updateBeta' | 'trRecent' | 'aiIconCustom' | 'aiModelCache'> & {
  recent: RecentFile[];
  locked: string[];
  /** the buttons of the bars and the main menu that are hidden (ids of bar-catalog.ts) */
  hiddenItems: string[];
  positions: Record<string, { sel: number; scroll: number; source: boolean }>;
  /** the widths chosen for the blocks of a document */
  blockWidths: Record<string, SavedRoom[]>;
  saveMemory: Record<string, SaveMemory>;
  updateBeta: boolean | null;
  userDefaults: Partial<Pick<typeof DEFAULTS, 'fontSize' | 'lineHeight' | 'smartWidth' | 'lineLetters' | 'classicLetters'>> | null;
  folder: string | null;
  lastColor: { color: string | null; bg: string | null };
  trRecent: string[];
  aiIconCustom: string | null;
  aiModelCache: Record<string, unknown>;
  draftMeta?: Record<string, DraftMeta>;
  emojiPins?: string[];
  emojiRecent?: string[];
  exportTheme?: string;
  headFontEn?: string;
  textFontEn?: string;
  imgColors?: string[];
  langChosen?: boolean;
  lastMoreTheme?: string;
  lastSaveDir?: string;
  logoChosen?: boolean;
  memeLogosOffered?: boolean;
  namePresets?: string[];
  pdfLayout?: string;
  themeFavs?: string[];
  themeRecent?: string[];
  welcomed?: boolean;
  zipPdf?: boolean;
  lastSavePlace?: SavePlace;
};

export interface TabGroup {
  id: GroupId;
  name: string;
  color: string;
  collapsed: boolean;
}

export interface Tab {
  id: TabId;
  path: string | null;
  pane: HTMLDivElement;
  wys: HTMLDivElement;
  src: HTMLDivElement;
  mode: string;
  md: string;
  baseline: string;
  diskContent: string;
  dirty: boolean;
  crepe: Crepe | null;
  cm: EditorView | null;
  mtime: number;
  untitledN: number;
  /** the name its text gives it, as its tab shows it while it has neither a file nor a `title` */
  textName: string | null;
  nameTimer?: number;
  align: string | null;
  /** a name of its own: given by hand, or the one it was saved or opened with */
  title: string | null;
  lastSnap: string;
  lastSnapTime: number;
  /** pictures of Fedo's own folder that could not be put beside the file, as told last */
  picturesLeft?: number;
  /** ends the short time after a click in which the page is held still */
  letScroll?: () => void;
  saveTimer: number | null;
  draftId: DraftId | null;
  /** the widths chosen for its blocks */
  rooms?: SavedRoom[];
  groupId: GroupId | null;
  locked?: boolean;
  draftTimer?: number;
  /** where the page goes as soon as it is shown */
  pendingScroll?: number;
  /** where the page was last seen: a hidden pane reads 0 */
  leftScroll?: number;
  /** scroll kept while split view moves the pane between sheets; applied once the pane is visible */
  splitScroll?: number;
  lastKeyAt?: number;
  aiNames?: unknown;
  /** the document is one the assistant made from another */
  aiOut?: { kind: string; icon?: string; working: boolean };
  /** how many marks of Fedora's changes were last read or stored; not set before that */
  marksStored?: number;
  /** «sync with Telegram» chosen while the document has no file */
  syncOnSave?: boolean;
  /** in Telegram but without a file on this computer: its id in the main process's list */
  telegramId?: string;
  /** it was opened from there or saved nowhere else: until it gets a file, saving it means updating its message */
  fromTelegram?: boolean;
  /** the version of Fedo's own copy that this tab last read or wrote */
  keptVersion?: string;
  /** the save to Telegram in progress, or the last one */
  keeping?: Promise<void>;
  /** some of its pictures are the smaller copies Telegram had */
  lightImages?: boolean;
}

export interface NewTabOptions {
  path?: string | null;
  content?: string;
  activate?: boolean;
  mode?: string;
  mtime?: number;
  index?: number;
  draftId?: DraftId | null;
  align?: string | null;
  title?: string | null;
  group?: GroupId | null;
}

/** what the save dialog returns; only `native` is set when the system dialog was chosen */
export interface SaveChoice {
  native?: boolean;
  /** «Connect Telegram» was pressed instead */
  connect?: boolean;
  /** the name typed, without an extension */
  name?: string;
  /** whether the document goes to Telegram; missing when the window could not ask */
  telegram?: boolean;
  /** where the document itself was written; null when no folder was chosen, or only exports for it */
  path?: string | null;
  ext?: string | null;
  folder?: string;
  copies?: string[];
  exports?: { kind: string; path: string; pdf?: boolean }[];
  /** the choices to remember for this file */
  memory?: SaveMemory;
}

/** two documents side by side */
export interface SplitState {
  /** the document on the right */
  a: TabId;
  /** the one on the left, null while it is being chosen */
  b: TabId | null;
  /** the right side's share of the width */
  ratio: number;
  vert: boolean;
  /** scrolling one document scrolls the other */
  sync?: boolean;
}

/** one window's part of the saved session */
export interface SessionWindow {
  tabs?: { path?: string; draft?: DraftId; mode?: string; group?: GroupId | null; align?: string | null }[];
  active?: string | null;
  split?: { a: string; b: string; ratio: number; vert: boolean; sync?: boolean } | null;
  groups?: TabGroup[];
}

/** the outline panel's live state */
export interface OutlineState {
  tab: Tab | null;
  items: { level: number; text: string; parent?: number; [key: string]: unknown }[];
  rows: HTMLElement[];
  active: number;
  lock: number;
  raf: number;
  rail?: HTMLElement | null;
  fill?: HTMLElement;
  mark?: HTMLElement;
  ro?: ResizeObserver;
  fresh?: boolean;
  frac?: number;
  hoverRow?: HTMLElement | null;
  pending?: boolean;
  keepT?: number;
}

export interface UpdateState {
  status: string;
  current: string;
  manual?: boolean;
  /** the running version is a beta */
  beta?: boolean;
  /** the newer version; null until one is found */
  version?: string | null;
  url?: string;
  notes?: string;
  error?: string;
  failedDownload?: boolean;
  speed?: number;
  percent?: number;
  total?: number;
  transferred?: number;
  checkedAt?: number;
}

// ---------- messages ----------
/** `neutral`: something was put away or set aside, neither good nor bad news */
export type ToastKind = 'ok' | 'info' | 'warn' | 'err' | 'neutral';
export interface ToastAction {
  label: string;
  run: () => unknown;
  icon?: string;
  /** the shortcut that does the same, one entry for each key */
  keys?: readonly string[];
  /** plain text next to the real button */
  quiet?: boolean;
}
export interface ToastOptions {
  /** a second, quieter line */
  sub?: string;
  /** instead of the usual icon of its kind */
  icon?: string;
  /** still working: it stays until the caller removes it */
  busy?: boolean;
  actions?: ToastAction[];
  ms?: number;
}
export interface SaveCardAction {
  icon: string;
  label: string;
  run: () => unknown;
  /** the card stays, and the button says this for a moment */
  done?: string;
}
export interface SaveCard {
  title: string;
  files: { name: string; folder?: string }[];
  notes?: { icon: string; text: string }[];
  actions: SaveCardAction[];
}
