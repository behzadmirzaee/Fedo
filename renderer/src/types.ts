// Shapes shared by several modules. Types only: nothing here ends up in the bundle.
import type { SaveMemory } from './save-memory.js';
import type { Crepe } from '@milkdown/crepe';
import type { EditorView } from '@codemirror/view';
import type { DEFAULTS } from './default-settings.js';
import type { DraftId, GroupId, TabId } from './ids.js';

export interface RecentFile {
  path: string;
  time: number;
}

export interface DraftMeta {
  align?: string | null;
  title?: string | null;
}

/** every setting: the ones with a default, plus those that exist only once the person has used a feature */
export type Settings = Omit<typeof DEFAULTS, 'recent' | 'locked' | 'positions' | 'saveMemory' | 'userDefaults' | 'folder' | 'lastColor' | 'trRecent' | 'aiIconCustom' | 'aiModelCache'> & {
  recent: RecentFile[];
  locked: string[];
  positions: Record<string, { sel: number; scroll: number; source: boolean }>;
  saveMemory: Record<string, SaveMemory>;
  userDefaults: Partial<Pick<typeof DEFAULTS, 'fontSize' | 'lineHeight' | 'pageWidth'>> | null;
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
  align: string | null;
  title: string | null;
  lastSnap: string;
  lastSnapTime: number;
  saveTimer: number | null;
  draftId: DraftId | null;
  groupId: GroupId | null;
  locked?: boolean;
  draftTimer?: number;
  pendingScroll?: number;
  /** scroll kept while split view moves the pane between sheets; applied once the pane is visible */
  splitScroll?: number;
  lastKeyAt?: number;
  aiNames?: unknown;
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
  version?: string;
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
