// The insert-block («/») menu: a grid of sections (title beside each row), opened by typing «/»
// at the end of an empty-ish line or by the block handle's «+». Crepe's own list menu is turned off.
import type { Ctx } from '@milkdown/kit/ctx';
import { commandsCtx } from '@milkdown/kit/core';
import { $prose } from '@milkdown/kit/utils';
import { Plugin, PluginKey, TextSelection } from '@milkdown/kit/prose/state';
import type { EditorView } from '@milkdown/kit/prose/view';
import type { NodeType } from '@milkdown/kit/prose/model';
import {
  addBlockTypeCommand, blockquoteSchema, bulletListSchema, clearTextInCurrentBlockCommand, codeBlockSchema,
  headingSchema, hrSchema, listItemSchema, orderedListSchema, paragraphSchema, selectTextNearPosCommand,
  setBlockTypeCommand, wrapInBlockTypeCommand,
} from '@milkdown/kit/preset/commonmark';
import { createTable } from '@milkdown/kit/preset/gfm';
import { imageBlockSchema } from '@milkdown/kit/component/image-block';
import { ICON, el } from './ui.js';
import { t as tr, langDir } from './i18n.js';
import { SLASH_SECTIONS, matchSlashItems, slashLabelKeys, slashItemOf } from './slash-items.js';
import type { SlashItem, SlashKey, SlashSection } from './slash-items.js';
import { MERMAID_LANG } from './code-block-kinds.js';
import { placeSlashMenu } from './slash-placement.js';
import { openTablePicker } from './table-picker.js';
import type { TableSize } from './table-picker.js';

const KEY = new PluginKey('nv-slash-menu');
const NARROW_SHEET = 460;
const ITEM_ICON: Record<SlashKey, string> = {
  h1: '', h2: '', h3: '', h4: '', h5: '', h6: '',
  text: ICON.paragraph, quote: ICON.quote, divider: ICON.hr,
  bulletList: ICON.ul, orderedList: ICON.ol, taskList: ICON.tickSquare,
  image: ICON.image, codeBlock: ICON.code, table: ICON.table, math: ICON.formula, diagram: ICON.diagram,
};
const SECTION_LABEL: Record<SlashSection, string> = {
  heading: 'editor.slash.heading', text: 'editor.slash.text', list: 'editor.slash.list', advanced: 'editor.slash.advanced',
};
const BLOCKED_PARENTS = new Set(['list_item', 'bullet_list', 'ordered_list', 'code_block', 'table_cell', 'table_header']);

function fullLabel(item: SlashItem): string {
  return tr(slashLabelKeys(item).full, { n: String(item.level) });
}

function runItem(ctx: Ctx, view: EditorView, item: SlashItem, size: TableSize = { cols: 3, rows: 3 }): void {
  const commands = ctx.get(commandsCtx);
  commands.call(clearTextInCurrentBlockCommand.key);
  const setType = (nodeType: NodeType, attrs?: Record<string, unknown>) => commands.call(setBlockTypeCommand.key, { nodeType, attrs });
  const wrap = (nodeType: NodeType, attrs?: Record<string, unknown>) => commands.call(wrapInBlockTypeCommand.key, { nodeType, attrs });
  const add = (nodeType: NodeType | ReturnType<typeof createTable>, attrs?: Record<string, unknown>) => commands.call(addBlockTypeCommand.key, { nodeType, attrs });
  if (item.level) { setType(headingSchema.type(ctx), { level: item.level }); return; }
  switch (item.key) {
    case 'text': setType(paragraphSchema.type(ctx)); return;
    case 'quote': wrap(blockquoteSchema.type(ctx)); return;
    case 'divider': add(hrSchema.type(ctx)); return;
    case 'bulletList': wrap(bulletListSchema.type(ctx)); return;
    case 'orderedList': wrap(orderedListSchema.type(ctx)); return;
    case 'taskList': wrap(listItemSchema.type(ctx), { checked: false }); return;
    case 'image': add(imageBlockSchema.type(ctx)); return;
    case 'codeBlock': setType(codeBlockSchema.type(ctx)); return;
    case 'math': add(codeBlockSchema.type(ctx), { language: 'LaTeX' }); return;
    case 'diagram': add(codeBlockSchema.type(ctx), { language: MERMAID_LANG }); return;
    case 'table': {
      const { from } = view.state.selection;
      add(createTable(ctx, size.rows, size.cols));
      commands.call(selectTextNearPosCommand.key, { pos: from });
      return;
    }
    default:
  }
}

/** Where the menu may open: an editable paragraph or heading, caret at its end, outside lists, code and tables. */
function blockAtCaret(view: EditorView): { start: number; text: string } | null {
  if (!view.editable) return null;
  const sel = view.state.selection;
  if (!(sel instanceof TextSelection) || !sel.empty) return null;
  const { $head } = sel;
  const parent = $head.parent;
  if (!['paragraph', 'heading'].includes(parent.type.name)) return null;
  if ($head.parentOffset !== parent.content.size) return null;
  for (let d = $head.depth - 1; d > 0; d--) if (BLOCKED_PARENTS.has($head.node(d).type.name)) return null;
  return { start: $head.before(), text: parent.textContent };
}

function tipFor(item: SlashItem): HTMLElement {
  return el('span', { class: 'sm-tip', role: 'tooltip' }, el('span', {}, fullLabel(item)),
    item.markdown ? el('kbd', { dir: 'ltr' }, item.markdown) : null);
}

function headingChip(item: SlashItem): HTMLElement {
  return el('button', { class: 'sm-chip', type: 'button', 'data-key': item.key, 'aria-label': fullLabel(item), role: 'menuitem' },
    el('span', { class: 'sm-h', dir: 'ltr', html: `H<sub>${String(item.level)}</sub>` }), tipFor(item));
}

function tile(item: SlashItem): HTMLElement {
  return el('button', { class: 'sm-tile', type: 'button', 'data-key': item.key, 'aria-label': fullLabel(item), role: 'menuitem' },
    el('span', { class: 'sm-ic', html: ITEM_ICON[item.key] }), el('span', { class: 'sm-l' }, tr(slashLabelKeys(item).short)), tipFor(item));
}

function sectionRow(section: SlashSection, items: SlashItem[]): HTMLElement {
  const body = section === 'heading'
    ? el('div', { class: 'sm-chips' }, items.map(headingChip))
    : el('div', { class: 'sm-tiles' }, items.map(tile));
  return el('div', { class: 'sm-sec', 'data-sec': section }, el('span', { class: 'sm-st' }, tr(SECTION_LABEL[section])), body);
}

/** The next button in a direction, by where the buttons sit on screen (works for chips and tiles alike). */
function neighbour(buttons: HTMLElement[], from: HTMLElement, key: string): HTMLElement | null {
  const a = from.getBoundingClientRect();
  const ax = a.left + a.width / 2, ay = a.top + a.height / 2;
  let best: HTMLElement | null = null, bestScore = Infinity;
  for (const b of buttons) {
    if (b === from) continue;
    const r = b.getBoundingClientRect();
    const dx = r.left + r.width / 2 - ax, dy = r.top + r.height / 2 - ay;
    const sameRow = Math.abs(dy) < a.height / 2;
    let score: number;
    if (key === 'ArrowLeft' || key === 'ArrowRight') {
      if (!sameRow || (key === 'ArrowLeft' ? dx >= 0 : dx <= 0)) continue;
      score = Math.abs(dx);
    } else {
      if (sameRow || (key === 'ArrowUp' ? dy >= 0 : dy <= 0)) continue;
      score = Math.abs(dy) * 4 + Math.abs(dx);
    }
    if (score < bestScore) { bestScore = score; best = b; }
  }
  return best;
}

class SlashMenuView {
  readonly menu: HTMLElement;
  private shown = false;
  private items: SlashItem[] = [];
  private active: SlashKey | null = null;
  private forcedAt: number | null = null;
  private dismissed: string | null = null;
  private readonly onPointerUp: (e: PointerEvent) => void;

  constructor(private readonly ctx: Ctx, private readonly view: EditorView) {
    this.menu = el('div', { class: 'nv-slash', role: 'menu', 'aria-label': tr('editor.slash.menuLabel'), hidden: true });
    this.menu.addEventListener('pointerdown', (e) => e.preventDefault()); // keep the caret in the document
    this.menu.addEventListener('pointermove', (e) => this.hoverFrom(e.target));
    this.menu.addEventListener('click', (e) => {
      const b = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-key]') : null;
      const item = slashItemOf(b?.dataset.key);
      if (item) this.run(item);
    });
    document.body.append(this.menu);
    // the block handle's «+» adds an empty line and asks Crepe's (now empty) menu to open: open this one instead
    this.onPointerUp = (e) => {
      const add = e.target instanceof Element ? e.target.closest('.milkdown-block-handle .operation-item') : null;
      if (!add || add !== add.parentElement?.firstElementChild || add.closest('.milkdown') !== view.dom.closest('.milkdown')) return;
      setTimeout(() => {
        const at = blockAtCaret(view);
        if (!at) return;
        this.forcedAt = at.start;
        this.update();
      }, 0);
    };
    document.addEventListener('pointerup', this.onPointerUp, true);
  }

  get open(): boolean { return this.shown; }

  update(): void {
    const at = blockAtCaret(this.view);
    if (!at) { this.forcedAt = null; this.hide(); return; }
    const forced = this.forcedAt === at.start;
    if (!forced) this.forcedAt = null;
    if (!forced && !at.text.startsWith('/')) { this.hide(); return; }
    const query = forced ? at.text : at.text.slice(1);
    if (/\s$/.test(query) || this.dismissed === `${String(at.start)}:${at.text}`) { this.hide(); return; }
    this.dismissed = null;
    this.render(query);
  }

  hide(): void {
    if (!this.shown) return;
    this.shown = false;
    this.menu.hidden = true;
  }

  dismiss(): void {
    const at = blockAtCaret(this.view);
    if (at) this.dismissed = `${String(at.start)}:${at.text}`;
    this.forcedAt = null;
    this.hide();
  }

  private render(query: string): void {
    this.items = matchSlashItems(query);
    if (!this.items.some((it) => it.key === this.active)) this.active = this.items[0]?.key ?? null;
    const sheet = this.view.dom.closest('#sheet, #sheet2');
    const narrow = !!sheet && sheet.clientWidth < NARROW_SHEET;
    this.menu.className = 'nv-slash' + (narrow ? ' top' : '') + (this.items.length ? '' : ' empty');
    this.menu.setAttribute('dir', langDir());
    this.menu.replaceChildren(...(this.items.length ? this.sections() : this.emptyState(query)));
    this.paintActive();
    this.menu.hidden = false;
    this.shown = true;
    const caret = this.view.coordsAtPos(this.view.state.selection.from);
    placeSlashMenu(this.menu, caret);
  }

  private sections(): HTMLElement[] {
    const rows: HTMLElement[] = [];
    for (const section of SLASH_SECTIONS) {
      const items = this.items.filter((it) => it.section === section);
      if (!items.length) continue;
      if (rows.length) rows.push(el('div', { class: 'sm-line', 'aria-hidden': 'true' }));
      rows.push(sectionRow(section, items));
    }
    return rows;
  }

  private emptyState(query: string): HTMLElement[] {
    const key = (k: string, label: string) => el('span', {}, el('kbd', { dir: 'ltr' }, k), label);
    return [
      el('div', { class: 'sm-empty' }, el('b', {}, tr('editor.slash.noResult')), el('span', {}, tr('editor.slash.noResultHint', { q: query }))),
      el('div', { class: 'sm-keys' }, key('Backspace', tr('editor.slash.keyEdit')), key('Esc', tr('common.close'))),
    ];
  }

  private buttons(): HTMLElement[] { return [...this.menu.querySelectorAll<HTMLElement>('[data-key]')]; }

  private paintActive(): void {
    for (const b of this.buttons()) b.classList.toggle('on', b.dataset.key === this.active);
  }

  private hoverFrom(target: EventTarget | null): void {
    const b = target instanceof Element ? target.closest<HTMLElement>('[data-key]') : null;
    const item = slashItemOf(b?.dataset.key);
    if (!item || item.key === this.active) return;
    this.active = item.key;
    this.paintActive();
  }

  /** Arrow keys, Enter and Escape while the menu is open; true when the key was used. */
  key(e: KeyboardEvent): boolean {
    if (!this.shown) return false;
    if (e.key === 'Escape') { this.dismiss(); return true; }
    if (!this.items.length) return false;
    if (e.key === 'Enter' || e.key === 'Tab') {
      const item = this.items.find((it) => it.key === this.active);
      if (item) this.run(item);
      return true;
    }
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return false;
    const buttons = this.buttons();
    const from = buttons.find((b) => b.dataset.key === this.active) ?? buttons[0];
    const next = from ? neighbour(buttons, from, e.key) : null;
    const item = slashItemOf(next?.dataset.key);
    if (item) { this.active = item.key; this.paintActive(); }
    return true;
  }

  private run(item: SlashItem): void {
    if (item.key === 'table') { this.pickTable(item); return; }
    this.forcedAt = null;
    this.hide();
    runItem(this.ctx, this.view, item);
    this.view.focus();
  }

  /** a table asks for its size first; the typed «/…» stays in the line until a size is picked */
  private pickTable(item: SlashItem): void {
    this.dismiss();
    this.view.focus();
    const sheet = this.view.dom.closest('#sheet, #sheet2');
    openTablePicker(this.view.coordsAtPos(this.view.state.selection.from), (size) => {
      runItem(this.ctx, this.view, item, size);
      this.view.focus();
    }, !!sheet && sheet.clientWidth < NARROW_SHEET);
  }

  destroy(): void {
    document.removeEventListener('pointerup', this.onPointerUp, true);
    this.menu.remove();
  }
}

/** The insert-block menu as an editor plugin. */
export const slashMenuPlugin = $prose((ctx) => {
  let current: SlashMenuView | null = null;
  return new Plugin({
    key: KEY,
    view(view) {
      current = new SlashMenuView(ctx, view);
      return { update: () => current?.update(), destroy: () => { current?.destroy(); current = null; } };
    },
    props: {
      handleKeyDown: (_view, e) => !!current?.key(e),
      handleDOMEvents: {
        blur: () => { setTimeout(() => { if (current && !current.menu.contains(document.activeElement)) current.hide(); }, 0); return false; },
      },
    },
  });
});
