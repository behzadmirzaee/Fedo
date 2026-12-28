import { CLASSIC_LETTERS, LINE_LETTERS } from './smart-width.js';

/** how many files the «recent» list keeps */
export const RECENT_MAX = 10;
/** how many files keep their caret and scroll place, and their choices in the save window */
export const FILE_MEMORY_MAX = 100;

// Fedo's own values for the document look; the user can keep their own defaults on top (settings.userDefaults)
export const FEDO_DOC = { fontSize: 17, lineHeight: 1.95, smartWidth: true, lineLetters: 75, classicLetters: 95 };
export const DOC_KEYS = Object.keys(FEDO_DOC);
/** how far each of them can go */
export const DOC_LIMITS = { fontSize: { min: 12, max: 32, step: 1 }, lineHeight: { min: 1.2, max: 3, step: 0.05 }, lineLetters: LINE_LETTERS, classicLetters: CLASSIC_LETTERS } as const;

/** the outline can show 1 line of a heading up to this many */
export const OUTLINE_MAX_LINES = 8;
/** how the outline labels each heading: 2.1, or a letter per level */
export const OUTLINE_NUM_FORMATS = ['digits', 'letters'] as const;

/** every setting the app knows, with the value a new install starts with */
export const DEFAULTS = {
  textFont: '', headFont: '', uiFont: '', zoom: 1, positions: {}, blockWidths: {}, saveMemory: {},
  theme: 'light', uiLang: 'fa', baseDir: 'rtl', dirMode: 'auto', fontSize: 17, smartWidth: true, lineLetters: 75, classicLetters: 95, lineHeight: 1.95,
  autosave: false, snapshotMinutes: 5, restoreSession: true, recent: [],
  sidebar: true, sideView: 'files', sideOutline: true, sideFiles: true, sideSplit: 0.42, outlineAll: false, outlineNumbers: true, outlineNumFormat: 'digits', outlineLines: 2, folder: null, spellcheck: false, locked: [], logo: '08', verticalTabs: false, hiddenItems: [],
  autoPair: true, pasteLink: true, plainAfterPaste: true, defaultExt: 'md', persianFixes: false,
  userDefaults: null,
  extColor: true, lastColor: { color: '#D93A3A', bg: null }, extImage: true, imgFrame: true,
  extTranslate: true, extGoogle: true, trTo: 'auto', trAlts: true, trAltClick: true, trRecent: [],
  updateAuto: true, updateDownload: false, updateInstallOnQuit: true,
  // null: not chosen yet; the first beta that runs turns it on, so the betas after the next stable version come too
  updateBeta: null,
  // Fedora (AI assistant)
  aiProvider: 'gemini', aiName: '', aiIcon: 0, aiIconCustom: null, aiPreview: true, aiMarks: true, aiLang: 'same', aiTabNames: true,
  aiNoticeOk: false, aiLevel: 'simple', aiExample: true, aiModelCache: {}, aiBaseUrl: '', aiOaiModel: '', aiOaiFallback: '', aiManual: false,
};
