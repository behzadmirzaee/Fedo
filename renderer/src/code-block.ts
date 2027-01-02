// The code block on the page: code, plain text, a Mermaid diagram or a LaTeX formula (#76, #35).
// Milkdown's CodeMirrorBlock keeps the text, undo and off-screen handling; this draws everything around it.
import { insertNewline } from '@codemirror/commands';
import type { KeyBinding } from '@codemirror/view';
import { CodeMirrorBlock, codeBlockConfig } from '@milkdown/kit/component/code-block';
import { TextSelection } from '@milkdown/kit/prose/state';
import type { Ctx } from '@milkdown/kit/ctx';
import type { Node as ProseNode } from '@milkdown/kit/prose/model';
import katex from 'katex';
import { latexError, mermaidError } from './block-errors.js';
import type { SourceError } from './block-errors.js';
import { errorText } from './block-error-text.js';
import {
  blockKind, DIAGRAM_SAMPLES, diagramSample, FORMULA_SAMPLE_FACES, FORMULA_SAMPLES, langLabel, langValue, QUICK_LANGS,
} from './code-block-kinds.js';
import type { BlockKind } from './code-block-kinds.js';
import { markError } from './error-mark.js';
import { getLang, langDir, t as tr } from './i18n.js';
import { languageMenuOpen, openLanguageMenu } from './language-menu.js';
import { orderFormulas } from './ltr-isolate.js';
import { renderMermaid } from './mermaid-render.js';
import { ROOM_ICON } from './block-room-icons.js';
import { chooseRoom } from './block-room-menu.js';
import { sideFade } from './side-fade.js';
import { codeNeed } from './smart-width.js';
import { el, ICON } from './ui.js';
import { smartTextSize, widen } from './wide-blocks.js';

const LATEX_HELP = 'https://katex.org/docs/supported.html';
const COPIED_MS = 2000;
const TYPING_PAUSE_MS = 250;
const WARN_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 8v5M12 16.5h.01M10.3 3.9L2.6 17.3c-.8 1.3.2 2.9 1.7 2.9h15.4c1.5 0 2.5-1.6 1.7-2.9L13.7 3.9c-.8-1.3-2.6-1.3-3.4 0z"/></svg>';
const PEN_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.75 20.4h7.5M12.8 3.96a2.1 2.1 0 0 1 3 0l1.1 1.1a2.1 2.1 0 0 1 0 3L8.3 16.7l-4.1.9.9-4.1z"/></svg>';
const OUT_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.5 5.5h5v5M18.5 5.5l-8 8M16.5 14v4a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 18V9A1.5 1.5 0 0 1 6 7.5h4"/></svg>';

const blocks = new WeakMap<Element, FedoCodeBlock>();
const drawn = new Set<FedoCodeBlock>();
export const codeBlockAt = (dom: Element): FedoCodeBlock | undefined => blocks.get(dom);
/** the theme or the document font changed: diagrams carry their colours and sizes inside, so draw them again */
export function redrawDiagrams(): void { for (const b of drawn) b.redraw(); }
/** the text size or the page width changed: every block takes the room it needs now, also far from the screen */
export function fitCodeBlocks(): void {
  for (const dom of document.querySelectorAll('.milkdown-code-block')) codeBlockAt(dom)?.refit();
}
const DIAGRAM_FRAME = 32;
const FORMULA_FRAME = 28;

const holdFocus = (e: Event): void => { e.preventDefault(); };
function button(cls: string, icon: string | null, label: string, run: () => void): HTMLButtonElement {
  const b = el('button', { type: 'button', class: cls }, icon ? el('span', { class: 'cb-i', html: icon }) : null, el('span', { class: 'cb-t' }, label));
  b.addEventListener('pointerdown', holdFocus);
  b.addEventListener('click', run);
  return b;
}
const keys = (...pairs: [string[], string][]): HTMLElement => el('span', { class: 'cb-keys' },
  pairs.map(([names, label]) => el('span', {}, el('span', { dir: 'ltr', class: 'cb-kbds' }, names.map((k) => el('kbd', {}, k))), label)));

/** the parts of one drawn block; made when it comes near the screen, dropped when it leaves */
interface Parts {
  head: HTMLElement;
  copy: HTMLButtonElement;
  edit: HTMLButtonElement;
  lang: HTMLButtonElement;
  hint: HTMLElement;
  samples: HTMLElement;
  view: HTMLElement;
  picture: HTMLElement;
  error: HTMLElement;
  foot: HTMLElement;
  stop: (() => void)[];
}

export class FedoCodeBlock extends CodeMirrorBlock {
  private parts: Parts | null = null;
  /** a diagram or formula shows its source only while it is being edited */
  private opened = false;
  private before = '';
  private kind: BlockKind | null = null;
  private drawnFor: string | null = null;
  private lastPicture = '';
  /** how wide the picture is when nothing limits it */
  private pictureWidth = 0;
  private drawTimer = 0;
  private drawSeq = 0;

  constructor(...args: ConstructorParameters<typeof CodeMirrorBlock>) {
    super(...args);
    blocks.set(this.dom, this);
    this.fitWidth();
    const base = this.codeMirrorKeymap;
    this.codeMirrorKeymap = () => [...this.ownKeys(), ...base()];
    this.createApp = () => ({
      mount: (root: Element) => { this.build(root); },
      unmount: () => { this.dismantle(); },
    });
  }

  get kindNow(): BlockKind { return blockKind(this.language.value); }
  get source(): string { return this.node.textContent; }
  private get drawnKind(): boolean { return this.kindNow === 'mermaid' || this.kindNow === 'latex'; }
  private get empty(): boolean { return this.source === ''; }

  /** the language's full name, also when the file has a short one («js») */
  private fullName(): string {
    const written = langLabel(this.language.value);
    const known = this.getAllLanguages().find((l) => [l.name, ...l.alias].some((n) => n.toLowerCase() === written.toLowerCase()));
    return known?.name ?? written;
  }

  // ---------- parts ----------

  private build(root: Element): void {
    const copy = button('cb-copy', ICON.copy, tr('common.copy'), () => { void this.copySource(); });
    const edit = button('cb-edit', ICON.code, '', () => { if (this.opened) this.close(); else this.open(); });
    edit.querySelector('.cb-t')?.replaceChildren(
      el('span', { class: 'when-shut when-free' }, tr('editor.diagram.edit')), el('span', { class: 'when-shut when-locked' }, tr('editor.diagram.see')), el('span', { class: 'when-open' }, tr('editor.block.done')));
    edit.querySelector('.cb-i')?.replaceChildren(el('span', { class: 'when-shut', html: ICON.code }), el('span', { class: 'when-open', html: ICON.check }));
    const room = button('cb-room', ROOM_ICON, tr('block.room'), () => { chooseRoom(this.view, this.dom, room); });
    const formulaRoom = button('cb-room cb-room-f', ROOM_ICON, tr('block.room'), () => { chooseRoom(this.view, this.dom, formulaRoom); });
    const lang = el('button', { type: 'button', class: 'cb-lang', 'aria-haspopup': 'listbox', 'aria-expanded': 'false' });
    lang.addEventListener('pointerdown', holdFocus);
    lang.addEventListener('click', () => { this.pickLanguage(); });
    const picture = el('div', { class: 'cb-pic', dir: 'ltr' });
    const parts: Parts = {
      copy, edit, lang, picture,
      head: el('div', { class: 'cb-head' }, el('span', { class: 'cb-acts' }, copy, edit, room), lang),
      hint: el('div', { class: 'cb-hint', 'aria-hidden': 'true' }),
      samples: el('div', { class: 'cb-samples' }),
      view: el('div', { class: 'cb-view' }, el('div', { class: 'cb-vl' }, tr('editor.code.preview')), picture, el('div', { class: 'cb-ghost' })),
      error: el('div', { class: 'cb-error', role: 'alert' }, el('span', { class: 'cb-i', html: WARN_ICON }), el('span', { class: 'cb-et' })),
      foot: el('div', { class: 'cb-foot' }),
      stop: [sideFade(this.cm.scrollDOM, this.cm.dom)],
    };
    const penButton = button('cb-pen', PEN_ICON, tr('editor.code.edit'), () => { this.open(); });
    const editor = el('div', { class: 'cb-src' }, this.cm.dom, parts.hint);
    for (const e of [parts.head, parts.samples, parts.view, parts.error, parts.foot]) { e.setAttribute('dir', langDir()); e.contentEditable = 'false'; }
    root.replaceChildren(parts.head, editor, parts.samples, parts.view, parts.error, parts.foot, penButton, formulaRoom);
    picture.addEventListener('click', () => { if (this.kindNow === 'latex') this.open(); });
    parts.stop.push(sideFade(picture, parts.view));
    this.parts = parts;
    this.kind = null;
    drawn.add(this);
    this.dom.addEventListener('focusout', this.left);
    this.refresh();
  }

  private dismantle(): void {
    clearTimeout(this.drawTimer);
    this.drawSeq++;
    this.parts?.stop.forEach((stop) => { stop(); });
    this.parts = null;
    this.drawnFor = null;
    drawn.delete(this);
    this.dom.removeEventListener('focusout', this.left);
  }

  /** matches everything on the block to its text and language */
  private refresh(): void {
    const p = this.parts;
    if (!p) return;
    const kind = this.kindNow;
    if (kind !== this.kind) this.changeKind(p, kind);
    const open = this.drawnKind && (this.opened || this.empty);
    this.dom.classList.toggle('cb-open', open);
    this.dom.classList.toggle('cb-shut', this.drawnKind && !open);
    this.dom.classList.toggle('cb-empty', this.empty);
    p.lang.replaceChildren(el('span', { dir: 'ltr' }, this.fullName()), el('span', { class: 'cb-i', html: ICON.chevDown }));
    if (this.drawnKind) this.draw();
    this.fitWidth();
  }

  private changeKind(p: Parts, kind: BlockKind): void {
    // changing the language of a block that has text: the writer is at work on it, so its source stays in view
    if (this.kind !== null && !this.empty) this.opened = true;
    this.kind = kind;
    this.drawnFor = null;
    this.lastPicture = '';
    this.pictureWidth = 0;
    p.picture.replaceChildren();
    this.showError(null);
    this.dom.dataset.kind = kind;
    p.lang.setAttribute('aria-label', tr('editor.code.language'));
    p.hint.textContent = tr(kind === 'latex' ? 'editor.formula.hint' : kind === 'mermaid' ? 'editor.diagram.hint' : 'editor.code.hint');
    p.view.querySelector('.cb-ghost')?.replaceChildren(tr(kind === 'latex' ? 'editor.formula.ghost' : 'editor.diagram.ghost'));
    p.samples.replaceChildren(...this.sampleButtons(kind));
    p.foot.replaceChildren(
      el('span', { class: 'when-empty' }, keys([['Enter'], tr('editor.block.finish')], [['Shift', 'Enter'], tr('editor.block.newLine')], [['Esc'], tr('editor.block.remove')])),
      el('span', { class: 'when-filled' }, keys([['Enter'], tr('editor.block.finish')], [['Shift', 'Enter'], tr('editor.block.newLine')], [['Esc'], tr('common.cancel')])),
      button('cb-help', OUT_ICON, tr('editor.formula.help'), () => { void window.api.openUrl(LATEX_HELP); }));
  }

  private sampleButtons(kind: BlockKind): HTMLElement[] {
    const label = (key: string): HTMLElement => el('span', { class: 'cb-sl' }, tr(key));
    if (kind === 'latex') {
      return [label('editor.block.samples'), ...FORMULA_SAMPLES.map((tex) => {
        const b = button('cb-chip', null, '', () => { this.fill(tex); });
        b.title = tex;
        b.setAttribute('aria-label', tex);
        katex.render(FORMULA_SAMPLE_FACES[tex], b, { throwOnError: false });
        return b;
      })];
    }
    if (kind === 'mermaid') {
      return [label('editor.block.samples'), ...DIAGRAM_SAMPLES.map((s) => button('cb-chip', null, tr(`editor.diagram.sample.${s}`), () => { this.fill(diagramSample(s, getLang())); }))];
    }
    return [label('editor.code.languageShort'),
      ...QUICK_LANGS.map((name) => button('cb-chip lat', null, name, () => { this.setLanguage(langValue(name)); this.cm.focus(); })),
      button('cb-chip more', null, tr('editor.code.more'), () => { this.pickLanguage(); })];
  }

  // ---------- picture ----------

  fitWidth(): void {
    const size = smartTextSize();
    if (size === null) { widen(this.dom, 0); return; }
    const kind = this.kindNow;
    widen(this.dom, kind === 'code' ? codeNeed(this.source, size) : kind === 'text' ? 0 : this.pictureWidth);
  }

  refit(): void { this.measurePicture(); this.fitWidth(); }

  private measurePicture(): void {
    const picture = this.parts?.picture;
    if (!picture) return;
    const diagram = picture.querySelector<SVGElement>('svg[id^="nv-mmd-"]');
    if (diagram) this.pictureWidth = (parseFloat(diagram.style.maxWidth) || 0) + DIAGRAM_FRAME;
    else if (smartTextSize() !== null) {
      const parts = [...picture.querySelectorAll<HTMLElement>('.katex-html > .katex-base')];
      this.pictureWidth = parts.reduce((sum, part) => sum + part.offsetWidth, 0) + FORMULA_FRAME;
    }
  }

  redraw(): void {
    if (this.kindNow !== 'mermaid') return;
    this.drawnFor = null;
    this.draw();
  }

  private draw(): void {
    const code = this.source;
    if (code === this.drawnFor) return;
    this.drawnFor = code;
    const turn = ++this.drawSeq;
    clearTimeout(this.drawTimer);
    if (!code.trim()) {
      this.lastPicture = '';
      this.parts?.picture.replaceChildren();
      this.dom.classList.remove('cb-stale');
      this.showError(null);
      return;
    }
    if (this.kindNow === 'latex') {
      try { this.showPicture(katex.renderToString(code, { displayMode: true, throwOnError: true })); } catch (e) { this.showStale(latexError(code, e)); }
      return;
    }
    const run = (): void => {
      void renderMermaid(code).then(
        (svg) => { if (turn === this.drawSeq) this.showPicture(svg); },
        (e: unknown) => { if (turn === this.drawSeq) this.showStale(mermaidError(code, e)); });
    };
    if (this.lastPicture) this.drawTimer = window.setTimeout(run, TYPING_PAUSE_MS);
    else run();
  }

  private showPicture(markup: string): void {
    this.lastPicture = markup;
    if (this.parts) {
      this.parts.picture.innerHTML = markup;
      orderFormulas(this.parts.picture);
      this.refit();
    }
    this.dom.classList.remove('cb-stale');
    this.showError(null);
  }

  /** the source can't be drawn right now: the last good picture stays, faded, so the page doesn't jump */
  private showStale(found: SourceError): void {
    this.dom.classList.toggle('cb-stale', !!this.lastPicture);
    this.showError(found);
  }

  private showError(found: SourceError | null): void {
    const p = this.parts;
    if (!p) return;
    const formula = this.kindNow === 'latex';
    this.dom.classList.toggle('cb-bad', !!found);
    const text = found ? errorText(found.error, formula ? 'formula' : 'diagram') : '';
    const kept = this.lastPicture ? ' ' + tr(formula ? 'editor.formula.kept' : 'editor.diagram.kept') : '';
    p.error.querySelector('.cb-et')?.replaceChildren(text ? text + kept : '');
    markError(this.cm, found?.span ?? null);
  }

  // ---------- editing ----------

  open(): void {
    if (!this.drawnKind || this.opened) return;
    // in safe mode a diagram's source may still be read and copied; a formula stays as it is
    if (!this.view.editable && this.kindNow === 'latex') return;
    this.opened = true;
    this.before = this.source;
    this.refresh();
    this.cm.requestMeasure();
    if (!this.view.editable) return;
    this.cm.focus();
    this.cm.dispatch({ selection: { anchor: this.cm.state.doc.length } });
  }

  /** puts the caret in the code at this place of the screen; false for a drawn block, which a click beside it does not open */
  caretAt(x: number, y: number): boolean {
    if (!this.parts || this.drawnKind || !this.view.editable) return false;
    const box = this.cm.contentDOM.getBoundingClientRect();
    const pos = this.cm.posAtCoords({ x: Math.max(box.left + 1, Math.min(x, box.right - 1)), y }, false);
    this.cm.focus();
    this.cm.dispatch({ selection: { anchor: pos } });
    return true;
  }

  /** the code keeps its own selection when the caret goes elsewhere */
  collapseSelection(): void {
    if (!this.parts || this.cm.state.selection.main.empty) return;
    this.cm.dispatch({ selection: { anchor: this.cm.state.selection.main.head } });
  }

  private close(): void {
    if (!this.opened || this.empty) return;
    this.opened = false;
    this.refresh();
  }

  private readonly left = (): void => {
    setTimeout(() => {
      if (!this.parts || !this.view.editable || languageMenuOpen() || !document.hasFocus() || this.dom.contains(document.activeElement)) return;
      this.close();
    }, 0);
  };

  /** closes the source and puts the caret on the line after the block */
  private finish(): boolean {
    const pos = this.getPos();
    if (pos === undefined) return false;
    this.opened = false;
    const { state } = this.view;
    const after = pos + this.node.nodeSize;
    const tr0 = state.tr;
    const next = state.doc.resolve(after).nodeAfter;
    const paragraph = state.schema.nodes.paragraph;
    if (!next?.isTextblock && paragraph) tr0.insert(after, paragraph.create());
    this.view.dispatch(tr0.setSelection(TextSelection.create(tr0.doc, after + 1)).scrollIntoView());
    this.view.focus();
    this.refresh();
    return true;
  }

  /** takes the block out; the caret goes back to the end of the line before it */
  remove(): boolean {
    const pos = this.getPos();
    const paragraph = this.view.state.schema.nodes.paragraph;
    if (pos === undefined || !paragraph || !this.view.editable) return false;
    const tr0 = this.view.state.tr;
    const end = pos + this.node.nodeSize;
    if (tr0.doc.resolve(pos).nodeBefore?.isTextblock) {
      tr0.delete(pos, end).setSelection(TextSelection.create(tr0.doc, pos - 1));
    } else {
      tr0.replaceWith(pos, end, paragraph.create());
      tr0.setSelection(TextSelection.create(tr0.doc, pos + 1));
    }
    this.view.dispatch(tr0.scrollIntoView());
    this.view.focus();
    return true;
  }

  private replaceText(text: string): void {
    const pos = this.getPos();
    if (pos === undefined) return;
    const { state } = this.view;
    const from = pos + 1, to = pos + 1 + this.node.content.size;
    this.view.dispatch(text ? state.tr.replaceWith(from, to, state.schema.text(text)) : state.tr.delete(from, to));
  }

  private fill(sample: string): void {
    this.opened = true;
    this.before = '';
    this.replaceText(sample);
    this.cm.focus();
    this.cm.dispatch({ selection: { anchor: this.cm.state.doc.length } });
  }

  private escape(): boolean {
    if (this.empty) return this.remove();
    if (!this.drawnKind) return false;
    if (this.kindNow === 'latex' && this.source !== this.before) {
      if (!this.before) return this.remove();
      this.replaceText(this.before);
    }
    return this.finish();
  }

  /** Enter on the last of two empty lines at the end of a block leaves it */
  private leaveOnBlankLines(): boolean {
    const { doc, selection } = this.cm.state;
    const text = doc.toString();
    if (!selection.main.empty || selection.main.head !== doc.length || !/\S[\s\S]*\n[ \t]*\n[ \t]*$/.test(text)) return false;
    this.replaceText(text.replace(/\s+$/, ''));
    return this.finish();
  }

  private ownKeys(): KeyBinding[] {
    return [
      { key: 'Enter', run: () => (this.kindNow === 'latex' ? this.finish() : this.leaveOnBlankLines()),
        shift: (view) => (this.kindNow === 'latex' ? insertNewline(view) : false) },
      { key: 'Escape', run: () => this.escape() },
      { key: 'Backspace', run: () => this.empty && this.remove() },
    ];
  }

  async copySource(): Promise<void> {
    await navigator.clipboard.writeText(this.source);
    const copy = this.parts?.copy;
    const label = copy?.querySelector('.cb-t'), icon = copy?.querySelector('.cb-i');
    if (!copy || !label || !icon) return;
    copy.classList.add('done');
    label.textContent = tr('editor.code.copied');
    icon.innerHTML = ICON.check;
    setTimeout(() => {
      copy.classList.remove('done');
      label.textContent = tr('common.copy');
      icon.innerHTML = ICON.copy;
    }, COPIED_MS);
  }

  private pickLanguage(): void {
    const anchor = this.parts?.lang;
    if (!anchor || !this.view.editable) return;
    openLanguageMenu({
      anchor, current: this.fullName(), languages: this.getAllLanguages(),
      pick: (value) => { this.setLanguage(value); },
      closed: () => { if (this.parts) this.cm.focus(); },
    });
  }

  // ---------- called by ProseMirror ----------

  override update(node: ProseNode): boolean {
    const known = super.update(node);
    if (known) { this.refresh(); this.fitWidth(); }
    return known;
  }

  override setSelection(anchor: number, head: number): void {
    if (this.drawnKind && !this.opened) {
      if (!this.view.editable) return;
      this.opened = true;
      this.before = this.source;
      this.refresh();
    }
    super.setSelection(anchor, head);
  }

  /** the whole block is selected (its handle was clicked): Delete and Ctrl+C belong to the document, not to the code */
  override selectNode(): void {
    this.selected.value = true;
    if (this.dom.contains(document.activeElement)) this.view.dom.focus({ preventScroll: true });
  }

  override destroy(): void {
    super.destroy();
    this.dismantle();
  }
}

/** Uses this view for every code block, and leaves drawing formulas and diagrams to it. */
export function useFedoCodeBlock(ctx: Ctx): void {
  ctx.update(codeBlockConfig.key, (prev) => ({ ...prev, nvBlock: FedoCodeBlock, renderPreview: () => null }));
}
