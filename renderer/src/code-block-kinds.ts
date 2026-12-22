// What a code block is (plain text, code, a Mermaid diagram or a LaTeX formula) and what its empty state offers.

export type BlockKind = 'text' | 'code' | 'mermaid' | 'latex';

const PLAIN = new Set(['', 'text', 'txt', 'plain', 'plaintext', 'plain text']);

export const isPlainLang = (lang: string): boolean => PLAIN.has(lang.toLowerCase());

export function blockKind(lang: string): BlockKind {
  const l = lang.toLowerCase();
  if (l === 'mermaid' || l === 'latex') return l;
  return isPlainLang(l) ? 'text' : 'code';
}

export const TEXT_LANG = 'Text';
export const MERMAID_LANG = 'mermaid';

/** the name shown on the block for the language written in the file */
export function langLabel(lang: string): string {
  if (isPlainLang(lang)) return TEXT_LANG;
  return blockKind(lang) === 'mermaid' ? 'Mermaid' : lang;
}
/** what is written in the file for a name picked from the list */
export function langValue(name: string): string {
  if (name === TEXT_LANG) return '';
  return name === 'Mermaid' ? MERMAID_LANG : name;
}

export const QUICK_LANGS = [TEXT_LANG, 'JavaScript', 'Python', 'HTML', 'CSS', 'JSON', 'Mermaid'] as const;

export const FORMULA_SAMPLES = ['x^2', '\\frac{a}{b}', '\\sqrt{x}', '\\sum_{i=1}^{n} i', '\\int_a^b f(x)\\,dx', '\\alpha'] as const;
/** the small picture on each sample's button */
export const FORMULA_SAMPLE_FACES: Readonly<Record<(typeof FORMULA_SAMPLES)[number], string>> = {
  'x^2': 'x^2', '\\frac{a}{b}': '\\tfrac{a}{b}', '\\sqrt{x}': '\\sqrt{x}', '\\sum_{i=1}^{n} i': '\\Sigma', '\\int_a^b f(x)\\,dx': '\\textstyle\\int', '\\alpha': '\\alpha',
};

export const DIAGRAM_SAMPLES = ['flow', 'sequence', 'gantt', 'bars'] as const;
export type DiagramSample = (typeof DIAGRAM_SAMPLES)[number];

const SAMPLE_FA: Readonly<Record<DiagramSample, string>> = {
  flow: 'flowchart LR\n  A[پیش‌نویس] --> B[بازبینی]\n  B --> C[انتشار]',
  sequence: 'sequenceDiagram\n  participant A as کاربر\n  participant B as سرور\n  A->>B: درخواست\n  B-->>A: پاسخ',
  gantt: 'gantt\n  dateFormat YYYY-MM-DD\n  section کارها\n  طراحی :done, a, 2026-01-01, 4d\n  پیاده‌سازی :active, b, after a, 6d\n  تست :c, after b, 3d',
  bars: 'xychart-beta\n  x-axis ["فروردین", "اردیبهشت", "خرداد", "تیر"]\n  y-axis 0 --> 80\n  bar [42, 55, 38, 61]\n  line [36, 49, 33, 54]',
};
const SAMPLE_EN: Readonly<Record<DiagramSample, string>> = {
  flow: 'flowchart LR\n  A[Draft] --> B[Review]\n  B --> C[Publish]',
  sequence: 'sequenceDiagram\n  participant A as User\n  participant B as Server\n  A->>B: Request\n  B-->>A: Response',
  gantt: 'gantt\n  dateFormat YYYY-MM-DD\n  section Tasks\n  Design :done, a, 2026-01-01, 4d\n  Build :active, b, after a, 6d\n  Test :c, after b, 3d',
  bars: 'xychart-beta\n  x-axis ["Jan", "Feb", "Mar", "Apr"]\n  y-axis 0 --> 80\n  bar [42, 55, 38, 61]\n  line [36, 49, 33, 54]',
};
export const diagramSample = (key: DiagramSample, lang: string): string => (lang === 'en' ? SAMPLE_EN : SAMPLE_FA)[key];
