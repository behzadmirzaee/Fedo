// Mermaid's colours, made from the sheet the diagram sits on (the app's theme, or an export's palette).
import { contrast, ensure, mix, onColor } from './contrast.js';

/** hex colours of one sheet */
export interface SheetColors {
  dark: boolean;
  bg: string;
  fg: string;
  muted: string;
  border: string;
  panel: string;
  accent: string;
}

const HUES_LIGHT = ['#E8590C', '#1A7F3C', '#8A3FA8', '#B7791F', '#C2255C', '#0B7285', '#5F5F68'];
const HUES_DARK = ['#FF9F5A', '#6FD08C', '#D7A6F0', '#E3B341', '#FF8FB3', '#66D9E8', '#A3A3AE'];
const DANGER = { light: '#B4251B', dark: '#FF8A80' };
const SCALE = 12;
const GIT_COLORS = 8;

/** series colours in order: the theme's accent, then orange, green, purple… each readable on the block */
export function seriesPalette(c: SheetColors): string[] {
  return [c.accent, ...(c.dark ? HUES_DARK : HUES_LIGHT)].map((h) => ensure(h, [c.panel], 3));
}

const each = (count: number, name: string, value: (i: number) => string): Record<string, string> =>
  Object.fromEntries(Array.from({ length: count }, (_, i) => [name + String(i), value(i)]));

export function mermaidVariables(c: SheetColors, font: string, fontSize: string): Record<string, unknown> {
  const palette = seriesPalette(c);
  const series = (i: number): string => palette[i % palette.length] ?? c.accent;
  const tint = (color: string, pct: number): string => mix(color, pct, c.panel);
  const strongBorder = mix(c.fg, 18, c.panel);
  const grid = mix(c.fg, 12, c.panel);
  // on an exported sheet the diagram sits on the page itself, where a tile of the page's colour would vanish
  const tile = c.bg === c.panel ? mix(c.fg, 4, c.panel) : c.bg;
  const orange = series(1);
  const danger = c.dark ? DANGER.dark : DANGER.light;
  const fgOn = (color: string): string => (contrast(c.fg, color) >= 4.5 ? c.fg : onColor(color));
  return {
    darkMode: c.dark, fontFamily: font, fontSize, background: c.panel,
    primaryColor: c.bg, primaryTextColor: c.fg, primaryBorderColor: strongBorder,
    secondaryColor: tint(c.accent, 14), secondaryTextColor: c.fg, secondaryBorderColor: c.accent,
    tertiaryColor: mix(c.fg, 4, c.panel), tertiaryTextColor: c.fg, tertiaryBorderColor: grid,
    lineColor: c.muted, textColor: c.fg, titleColor: c.fg, mainBkg: c.bg, nodeBorder: strongBorder, nodeTextColor: c.fg,
    clusterBkg: mix(c.fg, 4, c.panel), clusterBorder: grid, edgeLabelBackground: c.panel,
    specialStateColor: c.accent, innerEndBackground: c.accent, stateBorder: strongBorder,
    // sequence
    actorBkg: c.bg, actorBorder: strongBorder, actorTextColor: c.fg, actorLineColor: grid, signalColor: c.muted, signalTextColor: c.fg,
    noteBkgColor: tint(c.accent, 12), noteBorderColor: tint(c.accent, 45), noteTextColor: c.fg,
    labelBoxBkgColor: c.bg, labelBoxBorderColor: strongBorder, labelTextColor: c.fg, loopTextColor: c.fg,
    activationBkgColor: tint(c.accent, 20), activationBorderColor: c.accent,
    // gantt
    taskBkgColor: c.bg, taskBorderColor: strongBorder, taskTextColor: c.fg, taskTextLightColor: c.fg, taskTextDarkColor: c.fg, taskTextOutsideColor: c.fg,
    taskTextClickableColor: c.accent, activeTaskBkgColor: tint(c.accent, 20), activeTaskBorderColor: c.accent,
    doneTaskBkgColor: mix(c.fg, 9, c.panel), doneTaskBorderColor: mix(c.fg, 20, c.panel),
    critBkgColor: tint(orange, 18), critBorderColor: orange, todayLineColor: danger, gridColor: grid,
    sectionBkgColor: mix(c.fg, 3, c.panel), altSectionBkgColor: c.panel, sectionBkgColor2: mix(c.fg, 3, c.panel),
    // pie
    ...each(SCALE, 'pie', (i) => series(Math.max(0, i - 1))), pie12: series(11),
    pieSectionTextColor: c.dark ? '#141414' : '#ffffff', pieStrokeColor: c.panel, pieStrokeWidth: '2px', pieOuterStrokeWidth: '0px', pieOpacity: '1',
    pieTitleTextColor: c.fg, pieLegendTextColor: c.fg, pieTitleTextSize: '17px', pieLegendTextSize: '14px',
    // mindmap, timeline, kanban, treemap, radar
    ...each(SCALE, 'cScale', (i) => tint(series(i), 28)),
    ...each(SCALE, 'cScaleLabel', (i) => fgOn(tint(series(i), 28))),
    ...each(SCALE, 'cScalePeer', (i) => series(i)),
    ...each(SCALE, 'cScaleInv', (i) => series(i)),
    ...each(GIT_COLORS, 'git', series), ...each(GIT_COLORS, 'gitInv', series),
    ...each(GIT_COLORS, 'gitBranchLabel', (i) => onColor(series(i))),
    commitLabelColor: c.fg, commitLabelBackground: mix(c.fg, 6, c.panel), tagLabelColor: c.fg, tagLabelBackground: c.bg, tagLabelBorder: strongBorder,
    // journey
    ...each(GIT_COLORS, 'fillType', (i) => tint(series(i), 20)), faceColor: tint('#E3B341', 45),
    // quadrant
    quadrant1Fill: tint(c.accent, 12), quadrant2Fill: tile, quadrant3Fill: tile, quadrant4Fill: tile,
    quadrant1TextFill: c.muted, quadrant2TextFill: c.muted, quadrant3TextFill: c.muted, quadrant4TextFill: c.muted,
    quadrantPointFill: c.accent, quadrantPointTextFill: c.fg, quadrantXAxisTextFill: c.muted, quadrantYAxisTextFill: c.muted,
    quadrantInternalBorderStrokeFill: grid, quadrantExternalBorderStrokeFill: grid, quadrantTitleFill: c.fg,
    requirementBackground: c.bg, requirementBorderColor: strongBorder, requirementTextColor: c.fg, relationColor: c.muted, relationLabelColor: c.fg, relationLabelBackground: c.panel,
    archEdgeColor: c.muted, archEdgeArrowColor: c.muted, archGroupBorderColor: strongBorder,
    xyChart: {
      backgroundColor: 'transparent', titleColor: c.fg, plotColorPalette: palette.join(','),
      xAxisLabelColor: c.muted, xAxisTitleColor: c.muted, xAxisTickColor: grid, xAxisLineColor: grid,
      yAxisLabelColor: c.muted, yAxisTitleColor: c.muted, yAxisTickColor: grid, yAxisLineColor: grid,
    },
  };
}
