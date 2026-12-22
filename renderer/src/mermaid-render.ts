// Draws a Mermaid diagram in the colours of a sheet and the document's own font (used by the editor and by export).
import { mermaidCss } from './mermaid-css.js';
import { polishMermaid } from './mermaid-polish.js';
import { mermaidVariables, seriesPalette } from './mermaid-theme.js';
import type { SheetColors } from './mermaid-theme.js';

const FONT_SIZE = 15;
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

// sizes that keep a diagram near the width of a page: drawn wider, its text would shrink with it
const SIZES = {
  flowchart: { nodeSpacing: 44, rankSpacing: 48, padding: 14 },
  sequence: { height: 56, width: 140, actorMargin: 56, mirrorActors: false, messageFontSize: 14, actorFontSize: 15, noteFontSize: 14 },
  er: { minEntityHeight: 52, minEntityWidth: 110 },
  gantt: { useWidth: 700, fontSize: 13, sectionFontSize: 13, barHeight: 26, barGap: 8, leftPadding: 90 },
  architecture: { iconSize: 80, fontSize: 14, padding: 36 },
  quadrantChart: { chartWidth: 640, chartHeight: 480, titleFontSize: 17, quadrantLabelFontSize: 13, xAxisLabelFontSize: 13, yAxisLabelFontSize: 13, pointLabelFontSize: 13, pointRadius: 6.5, titlePadding: 12 },
  radar: { width: 380, height: 380, marginTop: 64, marginBottom: 40, marginLeft: 90, marginRight: 90 },
  sankey: { width: 620, height: 360, nodeWidth: 8, nodePadding: 18 },
  packet: { bitWidth: 20, rowHeight: 44, paddingX: 5, paddingY: 18 },
  treemap: { nodeWidth: 66, nodeHeight: 36 },
};

let library: Promise<typeof import('mermaid').default> | null = null;
let turn: Promise<unknown> = Promise.resolve();
let seq = 0;

async function draw(code: string, colors: SheetColors): Promise<string> {
  const palette = seriesPalette(colors);
  library ??= import('mermaid').then((m) => m.default);
  const mermaid = await library;
  // Mermaid sizes every label box for the font it is given, so the font must be the document's, and loaded
  const font = getComputedStyle(document.documentElement).getPropertyValue('--font-text').trim() || FALLBACK_FONT;
  const size = `${String(FONT_SIZE)}px`;
  await document.fonts.load(`${size} ${font}`, 'آب ab').catch(() => []);
  mermaid.initialize({ startOnLoad: false, theme: 'base', securityLevel: 'strict', suppressErrorRendering: true, fontFamily: font, themeCSS: mermaidCss(colors, palette), ...SIZES, themeVariables: mermaidVariables(colors, font, size) });
  const { svg } = await mermaid.render(`nv-mmd-${String(++seq)}`, code);
  return polishMermaid(svg, code, colors, palette);
}

/** Diagrams are drawn one at a time: Mermaid's settings are global, and an export may use other colours. */
export function renderMermaid(code: string, colors: SheetColors = appSheetColors()): Promise<string> {
  const job = turn.then(() => draw(code, colors));
  turn = job.catch(() => undefined);
  return job;
}
