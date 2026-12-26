// What a document can be saved as.
import { t as tr } from './i18n.js';
import type { Tab } from './types.js';

export interface SaveFormat {
  ext: string;
  readonly label: string;
  sub: string;
  tag: string;
  color: string;
  needsImages?: boolean;
}

/** the ready-made names of the save window */
export const DEFAULT_NAME_PRESETS = ['note', 'prompt', 'report', 'meeting', 'idea'];
export const SAVE_FORMATS: readonly SaveFormat[] = [
  { ext: 'md', label: 'Markdown', sub: '.md', tag: 'MD', color: '#0066DD' },
  { ext: 'txt', get label() { return tr('save.format.txt'); }, sub: '.txt', tag: 'TXT', color: '#6E6E78' },
  { ext: 'html', get label() { return tr('save.format.html'); }, sub: '.html', tag: 'HTML', color: '#D9730D' },
  { ext: 'pdf', label: 'PDF', sub: '.pdf', tag: 'PDF', color: '#D93A3A' },
  // only offered when the document has pictures on this computer: the document and its pictures, to send
  { ext: 'zip', get label() { return tr('save.format.zip'); }, sub: '.zip', tag: 'ZIP', color: '#7A4DD8', needsImages: true },
];
/** the formats that hold the document itself; the others are exports of it */
export const SAVE_KINDS: ReadonlySet<string> = new Set(['md', 'txt']);
/** the format the document itself is kept in */
export const documentFormat = (t: Tab, defaultExt: string): string => (/\.txt$/i.test(t.path ?? `.${defaultExt}`) ? 'txt' : 'md');
