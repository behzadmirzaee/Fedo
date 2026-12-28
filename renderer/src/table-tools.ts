// The floating tools above a selected table row or column (#74): their icons and labels.
// The buttons themselves are added by the patched table block; each one sends `nv-table-op` with its type.
import { tableBlockConfig } from '@milkdown/kit/component/table-block';
import type { Ctx } from '@milkdown/kit/ctx';
import { t as tr } from './i18n.js';
import { ROOM_ICON, TABLE_ROOM_TOOL } from './block-room-icons.js';
import { AUTO_WIDTH_TOOL } from './table-columns.js';

/** the tools Fedo adds next to Milkdown's own align and delete buttons */
export const TABLE_TOOLS = ['nv_row_above', 'nv_row_below', 'nv_row_up', 'nv_row_down', 'nv_col_prev', 'nv_col_next', 'nv_col_before', 'nv_col_after'] as const;
export type TableTool = (typeof TABLE_TOOLS)[number];

const svg = (d: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"></path></svg>`;
const ARROW_RIGHT = 'M5 12h14M13.5 6.5L19 12l-5.5 5.5';
const ARROW_LEFT = 'M19 12H5M10.5 6.5L5 12l5.5 5.5';

const ICONS: Record<string, string> = {
  nv_row_above: svg('M4 16h16M4 20h16M12 3v8M8 7h8'),
  nv_row_below: svg('M4 4h16M4 8h16M12 13v8M8 17h8'),
  nv_row_up: svg('M12 19V5M6.5 10.5L12 5l5.5 5.5'),
  nv_row_down: svg('M12 5v14M6.5 13.5L12 19l5.5-5.5'),
  align_col_left: svg('M4 6h16M4 10h10M4 14h16M4 18h10'),
  align_col_center: svg('M4 6h16M7 10h10M4 14h16M7 18h10'),
  align_col_right: svg('M4 6h16M10 10h10M4 14h16M10 18h10'),
  delete_row: svg('M19 9.5l-.8 9a2 2 0 0 1-2 1.8H7.8a2 2 0 0 1-2-1.8L5 9.5M20.5 6.5h-17M15.5 6.5l-.6-1.8A2 2 0 0 0 13 3.5h-2a2 2 0 0 0-1.9 1.2L8.5 6.5'),
};
ICONS.add_row = ICONS.add_col = svg('M12 5.5v13M5.5 12h13');
ICONS[AUTO_WIDTH_TOOL] = svg('M4 5v14M20 5v14M8 12h8M10.5 9.5L8 12l2.5 2.5M13.5 9.5L16 12l-2.5 2.5');
ICONS[TABLE_ROOM_TOOL] = ROOM_ICON;
ICONS.delete_col = ICONS.delete_row ?? '';

// Column icons are drawn for a left-to-right table (before = left). In a right-to-left table «before» is on the
// right, so the stylesheet mirrors them there and swaps their places (table-whole.ts marks each table's direction).
const COLUMN_ICONS: Record<string, string> = {
  nv_col_prev: svg(ARROW_LEFT),
  nv_col_next: svg(ARROW_RIGHT),
  nv_col_before: svg('M20 4v16M16 4v16M4 12h8M8 8v8'),
  nv_col_after: svg('M4 4v16M8 4v16M20 12h-8M16 8v8'),
};

const TITLES: Record<string, string> = {
  nv_row_label: 'context.table.row', nv_col_label: 'context.table.col',
  nv_row_above: 'context.table.addAbove', nv_row_below: 'context.table.addBelow',
  nv_row_up: 'context.table.moveUp', nv_row_down: 'context.table.moveDown',
  nv_col_prev: 'context.table.moveBefore', nv_col_next: 'context.table.moveAfter',
  nv_col_before: 'context.table.addBefore', nv_col_after: 'context.table.addAfter',
  align_col_left: 'context.table.alignLeft', align_col_center: 'context.table.alignCenter', align_col_right: 'context.table.alignRight',
  [AUTO_WIDTH_TOOL]: 'context.table.autoWidth',
  [TABLE_ROOM_TOOL]: 'block.room',
  delete_row: 'context.table.deleteRow', delete_col: 'context.table.deleteCol',
};

/** A type sent by a tool button, or null for anything else. */
export function tableToolFrom(value: unknown): TableTool | null {
  return TABLE_TOOLS.find((x) => x === value) ?? null;
}

/** Editor config: Fedo's icons and tooltips for every table button. */
export function tableToolsConfig(ctx: Ctx): void {
  ctx.update(tableBlockConfig.key, (prev) => ({
    ...prev,
    renderButton: (type) => COLUMN_ICONS[type] ?? ICONS[type] ?? prev.renderButton(type),
    nvTitle: (type: string) => { const key = TITLES[type]; return key ? tr(key) : ''; },
  }));
}
