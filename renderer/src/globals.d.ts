// The contract between the page and Electron (electron/preload.js), and the stand-in in shim.ts.
type FedoUnsubscribe = void;
type FedoListener<A extends unknown[] = []> = (fn: (...args: A) => void) => FedoUnsubscribe;
type FedoDraftId = import('./ids.js').DraftId;
type FedoVersionId = import('./ids.js').VersionId;
type FedoAiRunId = import('./ids.js').AiRunId;

interface FedoFileStat {
  exists: boolean;
  mtime?: number;
  size?: number;
}
interface FedoImageRef {
  relative?: string;
  absolute?: string;
}
/** a tab of another window over this one, in this window's coordinates; `names`: of the tabs being dragged */
interface FedoDragPoint {
  x: number;
  y: number;
  names?: string[] | null;
}
interface FedoTreeNode {
  type: 'file' | 'dir';
  name: string;
  path: string;
  children?: FedoTreeNode[];
}
interface FedoDraft {
  id: FedoDraftId;
  content: string;
  mtime: number;
  /** drafts.ts reads it */
  about?: unknown;
}
interface FedoVersion {
  id: FedoVersionId;
  time: number;
  kind: string;
  label: string;
  size: number;
  hash?: number | string;
  content?: string;
}
interface FedoAiService {
  provider: string;
  baseUrl: string;
}
interface FedoAiKeyInfo {
  has: boolean;
  mask: string;
  /** a server on this computer: it needs no key */
  local?: boolean;
}
type FedoAiModels =
  | { ok: true; models: import('./fedora-types.js').ModelInfo[]; noList?: boolean; probed?: number }
  | { ok: false; error: { kind: string; message?: string } };
interface FedoAppInfo {
  version: string;
  documents: string;
  desktop: string;
  userData?: string;
  platform?: string;
}
interface FedoWindowInfo {
  role: string;
  alwaysOnTop: boolean;
  count: number;
}

interface FedoApi {
  /** `closed`: what Ctrl+Shift+T brings back; `tab` is the one whose closing closed the window. Nothing when its tabs went to another window */
  closeNow(closed?: { session: import('./types.js').SessionWindow; tab?: unknown }): Promise<void>;
  tabClosed(tab: unknown): Promise<void>;
  reopenClosed(): Promise<void>;
  /** these documents came back another way */
  forgetClosed(drafts: string[]): Promise<void>;
  onReopenTab: FedoListener<[tab: unknown]>;
  onClosedState: FedoListener<[state: unknown]>;
  /** a closed window comes back and wants its unsaved documents from the window that kept them */
  onGiveBack: FedoListener<[request: number, drafts: string[]]>;
  gaveBack(request: number): Promise<void>;
  newWindow(): Promise<void>;
  detach(payload: unknown, opts?: { x?: number; y?: number; alwaysOnTop?: boolean }): Promise<boolean>;
  toMain(payload: unknown): Promise<boolean>;
  /** this window is closing: hands unsaved documents to another open one; false when there is none */
  leaveTabs(payload: unknown): Promise<boolean>;
  setOnTop(on: boolean): Promise<boolean>;
  winInfo(): Promise<FedoWindowInfo>;
  onReceiveTab: FedoListener<[payload: unknown, at?: unknown]>;
  sendTo(windowId: number, payload: unknown, at?: unknown): Promise<boolean>;
  booted(): Promise<void>;
  painted(): Promise<void>;
  dragDetach(payload: unknown, opts: { x: number; y: number; vertical?: boolean }): Promise<boolean>;
  dragSelf(point: { x: number; y: number; names?: string[] }): void;
  dragMove(x: number, y: number): void;
  dragEnd(x: number, y: number): void;
  /** null: it left this window */
  onDragHover(fn: (point: FedoDragPoint | null) => boolean): void;
  onMergeInto: FedoListener<[target: unknown]>;
  onDragDone: FedoListener;
  renameFile(from: string, to: string): Promise<{ ok: boolean; exists?: boolean; error?: string }>;
  onSetRole: FedoListener<[role: string]>;
  onStripMenu: FedoListener<[x: number, y: number]>;
  onKbdLang: FedoListener<[lang: string]>;
  setTitle(title: string): Promise<void>;
  setTitleBar(colors: { color: string; symbolColor: string }): Promise<void>;
  devtools(): Promise<void>;
  fullscreen(): Promise<void>;
  zoom(factor?: number): Promise<void>;
  find(text: string, opts?: unknown): Promise<void>;
  stopFind(): Promise<void>;
  edit(op: string): Promise<unknown>;
  pickImage(docPath: string | null): Promise<FedoImageRef | null>;
  onFound: FedoListener<[result: unknown]>;

  openDialog(): Promise<string[]>;
  openFolderDialog(): Promise<string | null>;
  saveDialog(name: string, filters?: unknown): Promise<string | null>;
  /** `encoding` is missing in the browser preview */
  readFile(path: string): Promise<{ content: string; mtime: number; encoding?: 'utf-8' | 'utf-16' | 'windows-1256' | 'damaged' }>;
  writeFile(path: string, content: string): Promise<{ mtime: number }>;
  stat(path: string): Promise<FedoFileStat>;
  makeZip(out: string, entries: { name: string; text?: string; path?: string; remove?: boolean }[]): Promise<{ ok: boolean; error?: string }>;
  reveal(path: string): Promise<boolean>;
  /** gives pictures from Fedo's own folder a place beside the document; `left` could not be copied */
  settleImages(docPath: string, content: string): Promise<{ content: string; left: number }>;
  copyRelative(fromDir: string, toDir: string, rels: string[]): Promise<{ copied: number; missing: string[] }>;
  copyFile(path: string): Promise<boolean>;
  /** puts `content` on the clipboard as a file called `name` */
  copyTextFile(name: string, content: string): Promise<boolean>;
  translate(text: string, from: string, to: string): Promise<{ ok: boolean; text?: string; src?: string | null; alts?: string[]; error?: string; offline?: boolean }>;
  /** MP3 bytes of `text` read aloud in `lang`, or null when Google's voice can't be reached */
  speech(text: string, lang: string): Promise<Uint8Array | null>;
  aiKeyInfo(service: FedoAiService): Promise<FedoAiKeyInfo>;
  /** an empty key removes the saved one */
  aiKeySet(service: FedoAiService, key: string): Promise<FedoAiKeyInfo>;
  /** the models of a service; `probe` also asks each one whether it answers, `key` tries a key that is not saved */
  aiModels(service: FedoAiService, options?: { probe?: boolean; only?: string[]; key?: string }): Promise<FedoAiModels>;
  aiRun(id: FedoAiRunId, config: { model?: string; [key: string]: unknown }, job: unknown): Promise<unknown>;
  aiCancel(id: FedoAiRunId): Promise<void>;
  onAiChunk: FedoListener<[id: FedoAiRunId, chunk: unknown]>;
  aiMarksLoad(path: string): Promise<unknown[]>;
  aiMarksSave(path: string, marks: unknown[]): Promise<unknown>;
  aiMarksMove(from: string, to: string, keep?: boolean): Promise<unknown>;
  /** «Save to Telegram»: telegram-state.ts reads what this reports */
  tgState(): Promise<unknown>; // tgEnable, tgScope, tgFile and tgResend answer with the new state too
  onTgState: FedoListener<[state: unknown]>;
  onTgNotice: FedoListener<[notice: { kind: 'paired' | 'token' | 'blocked' | 'big'; name?: string }]>;
  tgEnable(on: boolean): Promise<unknown>;
  tgToken(token: string): Promise<{ ok: boolean; error?: string }>;
  /** takes the token from the clipboard without it passing through the page */
  tgTokenPaste(): Promise<{ ok: boolean; error?: string }>;
  /** `greeting` is what the bot answers once the person pressed Start */
  tgPair(greeting: string): Promise<void>;
  tgOpenBot(): Promise<void>;
  tgOpenBotFather(): Promise<void>;
  tgDisconnect(): Promise<void>;
  tgTest(text: string): Promise<{ ok: boolean; error?: string }>;
  tgScope(scope: 'mine' | 'all'): Promise<unknown>;
  tgFile(path: string, on: boolean): Promise<unknown>;
  tgSaved(path: string): Promise<void>;
  tgMoved(from: string, to: string): Promise<void>;
  tgCopied(from: string, to: string): Promise<void>;
  tgOpened(path: string): Promise<void>;
  tgSendNow(): Promise<void>;
  tgResend(id: string): Promise<unknown>;
  /** documents to open from Telegram, and the text of one: telegram-open.ts reads both */
  tgDocs(): Promise<unknown>;
  tgRead(id: string): Promise<unknown>;
  /** a document opened from Telegram was saved at `path` */
  tgAdopt(id: string, path: string): Promise<void>;
  /** the text of a document opened from Telegram, with its pictures placed for a file at `path` */
  tgSettle(id: string, path: string, content: string): Promise<string>;
  /**
   * Saves a document in Telegram alone; `id` when it was there before, `seen` the version its tab last read or wrote.
   * `changed`: nothing was written, because another tab or window saved a text this one has not seen
   */
  tgKeep(name: string, content: string, id: string | undefined, soon: boolean, seen: string | undefined): Promise<{ id: string; version: string; state: unknown } | { changed: true }>;
  /** Fedo's own copy of such a document, or null: kept-copy.ts reads it */
  tgCopy(id: string): Promise<unknown>;
  /** a document without a file: sends its draft; `id` when it was sent before. Answers with its id and the new state */
  tgDraft(draftId: FedoDraftId, name: string, id?: string): Promise<{ id: string; state: unknown }>;
  openUrl(url: string): Promise<unknown>;
  draftSave(id: FedoDraftId, content: string, about: unknown): Promise<unknown>;
  draftDelete(id: FedoDraftId): Promise<unknown>;
  draftList(): Promise<FedoDraft[]>;
  draftRead(id: FedoDraftId): Promise<FedoDraft | null>;
  /** those whose tab was closed: shelf.ts reads them */
  draftsClosed(): Promise<{ id: FedoDraftId; about: unknown }[]>;
  /** opens a file with the system's program; what may be a program or is on another computer than the document `from` is only opened when `sure` */
  openExternal(path: string, options?: { sure?: boolean; from?: string }): Promise<'opened' | 'missing' | 'ask' | 'ask-network' | { error: string }>;
  saveImage(docPath: string | null, name: string, bytes: Uint8Array): Promise<FedoImageRef>;
  readImage(path: string): Promise<Uint8Array<ArrayBuffer>>;
  saveEditedImage(original: string, ext: string, bytes: Uint8Array): Promise<{ name: string; absolute: string }>;
  fetchImage(url: string): Promise<{ bytes: Uint8Array<ArrayBuffer>; type: string }>;
  tree(dir: string): Promise<FedoTreeNode[]>;
  watch(path: string): Promise<void>;
  unwatch(path: string): Promise<void>;
  pathForFile(file: File): string;

  historyList(path: string): Promise<FedoVersion[]>;
  historyAdd(path: string, content: string, kind: string, label?: string): Promise<{ id: FedoVersionId; skipped?: boolean }>;
  historyRead(path: string, id: FedoVersionId): Promise<string>;
  historyLabel(path: string, id: FedoVersionId, label: string): Promise<unknown>;
  historyDelete(path: string, id: FedoVersionId): Promise<unknown>;
  historyMove(from: string, to: string): Promise<unknown>;

  getSettings(): Promise<Record<string, unknown> | null>;
  changeSettings(change: import('./settings-sync.js').SettingsChange): Promise<unknown>;
  onSettingsChanged: FedoListener<[news: Record<string, unknown>]>;
  getSession(): Promise<unknown>;
  setSession(session: unknown): Promise<unknown>;
  customThemes(): Promise<{ id: string; name: string; css: string }[]>;
  openThemesFolder(): Promise<unknown>;

  exportHTML(html: string, suggested: string, directPath?: string): Promise<string | null>;
  exportPDF(html: string, suggested: string, baseDir: string | null, layout: string, directPath?: string): Promise<string | null>;
  info(): Promise<FedoAppInfo>;
  /** the creator's photo: the last one fetched, and the one on GitHub now (null when there is none) */
  creatorPhotoSaved(): Promise<Uint8Array<ArrayBuffer> | null>;
  creatorPhotoLatest(): Promise<Uint8Array<ArrayBuffer> | null>;
  setSpellcheck(on: boolean): Promise<unknown>;
  setLogo(id: string): Promise<unknown>;

  updateState(): Promise<import('./types.js').UpdateState>;
  updateCheck(): Promise<unknown>;
  updateDownload(): Promise<unknown>;
  updateInstall(): Promise<unknown>;
  updateOpenPage(which?: string): Promise<unknown>;
  updateConfig(config: unknown): Promise<unknown>;
  onUpdateState: FedoListener<[state: import('./types.js').UpdateState]>;
  onOpenPath: FedoListener<[path: string]>;
  ready(): Promise<{ files: string[]; role?: string; payload?: { restore?: import('./types.js').SessionWindow; claimed?: string[]; reopened?: { last: unknown } }; closed?: unknown; alwaysOnTop?: boolean; dragging?: boolean }>;
  reloadWindows(): Promise<unknown>;
  onUiLangChanged: FedoListener;
  onRequestClose: FedoListener;
  onFileChanged: FedoListener<[path: string]>;
}

/** values main.ts and the app put on the window, and Chromium APIs missing from lib.dom */
interface Window {
  api: FedoApi;
  __nvFonts?: string[];
  __nvFaFaces?: Set<string>;
  __nvReady?: boolean;
  queryLocalFonts(): Promise<{ family: string }[]>;
  // hooks the tests use when the page runs on shim.ts
  __nv?: unknown;
  __fd?: unknown;
  /** legacy fallback for paste events without their own clipboard */
  clipboardData?: DataTransfer;
  __ai?: { key?: string; reply?: (job: unknown) => string | { error: unknown }; delay?: number; fallback?: boolean; cut?: 'limit' | 'closed' };
  __aiJobs?: unknown[];
  __aiCancel?: string;
  __marks?: Record<string, unknown[]>;
  __upd?: import('./types.js').UpdateState;
  __nvSettings?: Record<string, unknown>;
  __closed?: boolean;
  __installed?: boolean;
  __export?: string;
  __opened?: string;
  __newWindow?: number;
  __detached?: unknown;
}

interface Navigator {
  keyboard?: EventTarget & { getLayoutMap?: () => Promise<Map<string, string>> };
}
