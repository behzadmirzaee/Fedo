// The insert-block («/») menu's items and how a typed query picks them. No DOM, no editor.
import fa from './i18n/fa.js';
import en from './i18n/en.js';

export const SLASH_SECTIONS = ['heading', 'text', 'list', 'advanced'] as const;
export type SlashSection = (typeof SLASH_SECTIONS)[number];

const HEADING_KEYS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'] as const;
export const SLASH_KEYS = [
  ...HEADING_KEYS,
  'text', 'quote', 'divider',
  'bulletList', 'orderedList', 'taskList',
  'image', 'codeBlock', 'table', 'math', 'diagram',
] as const;
export type SlashKey = (typeof SLASH_KEYS)[number];

/** One entry of the menu: which section it sits in and the words it is found by. */
export interface SlashItem {
  key: SlashKey;
  section: SlashSection;
  /** heading level for H1 to H6, otherwise 0 */
  level: number;
  /** the Markdown a writer could type instead, shown in the hover tip */
  markdown: string;
}

const HEADINGS: SlashItem[] = HEADING_KEYS.map((key, i) => ({
  key, section: 'heading', level: i + 1, markdown: '#'.repeat(i + 1),
}));

export const SLASH_ITEMS: readonly SlashItem[] = [
  ...HEADINGS,
  { key: 'text', section: 'text', level: 0, markdown: '' },
  { key: 'quote', section: 'text', level: 0, markdown: '>' },
  { key: 'divider', section: 'text', level: 0, markdown: '---' },
  { key: 'bulletList', section: 'list', level: 0, markdown: '-' },
  { key: 'orderedList', section: 'list', level: 0, markdown: '1.' },
  { key: 'taskList', section: 'list', level: 0, markdown: '[ ]' },
  { key: 'image', section: 'advanced', level: 0, markdown: '' },
  { key: 'codeBlock', section: 'advanced', level: 0, markdown: '```' },
  { key: 'table', section: 'advanced', level: 0, markdown: '' },
  { key: 'math', section: 'advanced', level: 0, markdown: '$$' },
  { key: 'diagram', section: 'advanced', level: 0, markdown: '```mermaid' },
];

/** i18n keys for an item's full name (hover tip) and its short tile label */
export function slashLabelKeys(item: SlashItem): { full: string; short: string } {
  if (item.level) return { full: 'editor.heading', short: '' };
  const name = item.key === 'text' ? 'plainText' : item.key;
  return { full: `editor.slash.${name}`, short: `editor.slash.short.${name}` };
}

const DICTS: readonly Readonly<Record<string, string | undefined>>[] = [fa, en];
const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const EXTRA_WORDS: Partial<Record<SlashKey, string[]>> = {
  text: ['paragraph', 'پاراگراف'],
  divider: ['hr', 'line', 'خط'],
  bulletList: ['ul', 'list', 'فهرست'],
  orderedList: ['ol', 'list', 'فهرست'],
  taskList: ['todo', 'task', 'checkbox', 'list', 'کارها', 'فهرست'],
  codeBlock: ['code'],
  math: ['latex', 'formula'],
  diagram: ['mermaid', 'chart', 'flowchart', 'graph', 'فلوچارت', 'چارت'],
};

/** Lower case, Latin digits, no spaces or zero-width joiners: «تیتر ۲» and «h 2» both compare as one word. */
export function normalizeQuery(text: string): string {
  let out = '';
  for (const ch of text.toLowerCase()) {
    const f = FA_DIGITS.indexOf(ch);
    const a = AR_DIGITS.indexOf(ch);
    if (f >= 0) out += String(f);
    else if (a >= 0) out += String(a);
    else if (!/[\s\u200c\u200d]/.test(ch)) out += ch;
  }
  return out.replace(/ي/g, 'ی').replace(/ك/g, 'ک');
}

function wordsOf(item: SlashItem): string[] {
  const keys = slashLabelKeys(item);
  const words: string[] = [item.key];
  for (const dict of DICTS) {
    const full = dict[keys.full];
    if (full) words.push(full.replace('{n}', String(item.level)));
    const short = keys.short ? dict[keys.short] : undefined;
    if (short) words.push(short);
  }
  if (item.level) words.push(`h${String(item.level)}`, `تیتر${String(item.level)}`);
  return [...words, ...(EXTRA_WORDS[item.key] ?? [])].map(normalizeQuery);
}

const WORDS = new Map<SlashKey, string[]>(SLASH_ITEMS.map((it) => [it.key, wordsOf(it)]));

/** The items a query after «/» matches, by their Persian or English names, in menu order. */
export function matchSlashItems(query: string): SlashItem[] {
  const q = normalizeQuery(query);
  if (!q) return [...SLASH_ITEMS];
  return SLASH_ITEMS.filter((it) => (WORDS.get(it.key) ?? []).some((w) => w.includes(q)));
}

/** The item a `data-key` names, or null for anything else. */
export function slashItemOf(key: string | undefined): SlashItem | null {
  return SLASH_ITEMS.find((it) => it.key === key) ?? null;
}
