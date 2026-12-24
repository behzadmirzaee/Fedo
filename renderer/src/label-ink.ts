// Persian fonts leave room for letters that hang below the line, so a name in Latin letters or digits
// («Markdown», «README.md», «۱۰۰٪») looks too high in its button. This says which labels to lower, and by how much.
export type LabelInk = 'latin' | 'mixed';

const PERSIAN = /(?=\p{L})\p{Script=Arabic}/u;
const LATIN = /\p{Script=Latin}/u;
const DIGIT = /\p{Nd}/u;
export function inkOf(text: string): LabelInk | null {
  if (PERSIAN.test(text)) return LATIN.test(text) ? 'mixed' : null;
  return LATIN.test(text) || DIGIT.test(text) ? 'latin' : null;
}

const MEASURED_AT = 100;
const MOST = 0.2;
const CAPITAL = 'H';
/** the gap, in em, between the middle of a line with `sample` in it and the middle of its capital letters */
function dropOf(sample: string, family: string): number {
  const pen = document.createElement('canvas').getContext('2d');
  if (!pen) return 0;
  const font = `500 ${MEASURED_AT}px ${family}`;
  pen.font = font;
  const line = document.createElement('div');
  line.style.cssText = 'position:fixed;visibility:hidden;white-space:nowrap';
  line.style.font = font;
  const foot = document.createElement('span');
  foot.style.display = 'inline-block';
  line.append(sample, foot);
  document.body.append(line);
  const box = line.getBoundingClientRect();
  const below = foot.getBoundingClientRect().bottom - (box.top + box.height / 2);
  line.remove();
  return Math.min(MOST, Math.max(0, (pen.measureText(CAPITAL).actualBoundingBoxAscent / 2 - below) / MEASURED_AT));
}

/** call it whenever the interface font changes */
export async function fitLatinLabels(): Promise<void> {
  const root = document.documentElement;
  const family = getComputedStyle(root).getPropertyValue('--font-ui');
  const mixed = `${CAPITAL}ب`;
  await document.fonts.load(`500 ${MEASURED_AT}px ${family}`, mixed).catch(() => []);
  if (getComputedStyle(root).getPropertyValue('--font-ui') !== family) return;
  root.style.setProperty('--latin-drop', `${dropOf(CAPITAL, family).toFixed(3)}em`);
  // half way, so the Persian letters beside them do not sink
  root.style.setProperty('--mixed-drop', `${(dropOf(mixed, family) / 2).toFixed(3)}em`);
}
