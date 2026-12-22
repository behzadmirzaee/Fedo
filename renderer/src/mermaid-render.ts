// Draws a Mermaid diagram in the colours of a sheet and the document's own font (used by the editor and by export).
import { polishMermaid } from './mermaid-polish.js';
import { mermaidVariables, seriesPalette } from './mermaid-theme.js';
import type { SheetColors } from './mermaid-theme.js';

const FONT_SIZE = 16;
const GANTT_WIDTH = 700; // about the width of a page of text: drawn wider, its labels shrink until they can't be read
const FALLBACK_FONT = "'Vazirmatn', 'Segoe UI', sans-serif";

/** any CSS colour as #rrggbb */
function toHex(css: string, fallback: string): string {
  const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (!c || !css) return fallback;
  c.fillStyle = fallback;
  c.fillStyle = css;
  c.fillRect(0, 0, 1, 1);
  return '#' + [...c.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((v) => v.toString(16).padStart(2, '0')).join('');
}

/** the sheet described by CSS variables (`read` returns the value of one of them) */
export function sheetColors(read: (name: string) => string, dark: boolean): SheetColors {
  const hex = (name: string, fallback: string) => toHex(read(name).trim(), fallback);
  return {
    dark, bg: hex('--bg', '#ffffff'), fg: hex('--fg', '#1d1d1f'), muted: hex('--muted', '#5f5f68'), border: hex('--border', '#e6e6ea'),
    panel: hex('--panel', '#f4f4f7'), accent: hex('--accent', '#0066dd'),
  };
}
export function appSheetColors(): SheetColors {
  const cs = getComputedStyle(document.documentElement);
  return sheetColors((name) => cs.getPropertyValue(name), cs.colorScheme.includes('dark'));
}

// flat boxes with soft corners, like the app's own cards
const THEME_CSS = '.node, .node *, .cluster rect, .actor, .note, .classGroup rect, .eventWrapper { filter: none !important; } .node rect, .cluster rect, rect.actor, rect.note, rect.task { rx: 8px; ry: 8px; }';

let library: Promise<typeof import('mermaid').default> | null = null;
let turn: Promise<unknown> = Promise.resolve();
let seq = 0;

async function draw(code: string, colors: SheetColors): Promise<string> {
  library ??= import('mermaid').then((m) => m.default);
  const mermaid = await library;
  // Mermaid sizes every label box for the font it is given, so the font must be the document's, and loaded
  const font = getComputedStyle(document.documentElement).getPropertyValue('--font-text').trim() || FALLBACK_FONT;
  const size = `${String(FONT_SIZE)}px`;
  await document.fonts.load(`${size} ${font}`, 'آب ab').catch(() => []);
  mermaid.initialize({ startOnLoad: false, theme: 'base', securityLevel: 'strict', suppressErrorRendering: true, fontFamily: font, themeCSS: THEME_CSS, gantt: { useWidth: GANTT_WIDTH, fontSize: 13, sectionFontSize: 13, barHeight: 26, barGap: 6, leftPadding: 90 }, themeVariables: mermaidVariables(colors, font, size) });
  const { svg } = await mermaid.render(`nv-mmd-${String(++seq)}`, code);
  return polishMermaid(svg, code, colors, seriesPalette(colors));
}

/** Diagrams are drawn one at a time: Mermaid's settings are global, and an export may use other colours. */
export function renderMermaid(code: string, colors: SheetColors = appSheetColors()): Promise<string> {
  const job = turn.then(() => draw(code, colors));
  turn = job.catch(() => undefined);
  return job;
}
