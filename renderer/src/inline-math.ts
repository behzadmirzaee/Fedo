// A formula inside a line ($…$): drawn with KaTeX, edited in a small field under it.
import { computePosition, flip, offset, shift } from '@floating-ui/dom';
import { NodeSelection, Plugin, PluginKey, TextSelection } from '@milkdown/kit/prose/state';
import { $prose } from '@milkdown/kit/utils';
import type { Node as ProseNode } from '@milkdown/kit/prose/model';
import type { EditorView, NodeView } from '@milkdown/kit/prose/view';
import katex from 'katex';
import { latexError } from './block-errors.js';
import { errorText } from './block-error-text.js';
import { langDir, t as tr } from './i18n.js';
import { orderFormulas } from './ltr-isolate.js';
import { el } from './ui.js';

const NODE = 'math_inline';
const texOf = (node: ProseNode): string => String(node.attrs.value ?? '');

/** the formula was reached with the arrow keys: it is only selected, Enter opens it */
let byArrow = false;
document.addEventListener('keydown', (e) => { byArrow = e.key.startsWith('Arrow'); }, true);
document.addEventListener('pointerdown', () => { byArrow = false; }, true);

class InlineMath implements NodeView {
  readonly dom: HTMLElement;
  private field: HTMLInputElement | null = null;
  private pop: HTMLElement | null = null;

  constructor(private node: ProseNode, private readonly view: EditorView, private readonly getPos: () => number | undefined) {
    this.dom = el('span', { 'data-type': NODE, class: 'nv-math' });
    this.dom.addEventListener('click', () => { if (this.dom.classList.contains('on')) this.edit(); });
    this.draw(texOf(node));
  }

  private draw(tex: string): void {
    this.dom.dataset.value = tex;
    try {
      this.dom.innerHTML = katex.renderToString(tex || '\\square', { throwOnError: true });
      orderFormulas(this.dom);
      this.dom.classList.remove('bad');
      this.dom.removeAttribute('title');
    } catch (e) {
      this.dom.classList.add('bad');
      this.dom.textContent = tex;
      this.dom.title = errorText(latexError(tex, e).error, 'formula') + (this.view.editable ? ' · ' + tr('editor.formula.clickToFix') : '');
    }
  }

  edit(): void {
    if (this.pop || !this.view.editable) return;
    const field = el('input', { type: 'text', dir: 'ltr', value: texOf(this.node), 'aria-label': tr('editor.formula.hint'), placeholder: tr('editor.formula.hint'), spellcheck: 'false' });
    const key = (name: string, label: string): HTMLElement => el('span', {}, el('kbd', {}, name), label);
    const pop = el('div', { class: 'nv-math-pop', dir: langDir() }, field, el('div', { class: 'cb-keys' }, key('Enter', tr('editor.block.finish')), key('Esc', tr('common.cancel'))));
    field.addEventListener('input', () => { this.draw(field.value); this.place(); });
    field.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key !== 'Enter' && e.key !== 'Escape') return;
      e.preventDefault();
      this.finish(e.key === 'Enter', true);
    });
    field.addEventListener('blur', () => { if (document.hasFocus()) this.finish(true, false); });
    this.field = field;
    this.pop = pop;
    this.dom.classList.add('editing');
    document.body.append(pop);
    this.place();
    field.focus({ preventScroll: true });
    field.setSelectionRange(field.value.length, field.value.length);
  }

  private place(): void {
    const pop = this.pop;
    if (!pop) return;
    void computePosition(this.dom, pop, { strategy: 'fixed', placement: 'bottom', middleware: [offset(8), flip({ padding: 8 }), shift({ padding: 8 })] })
      .then(({ x, y }) => { Object.assign(pop.style, { left: `${String(Math.round(x))}px`, top: `${String(Math.round(y))}px` }); });
  }

  private shut(): void {
    const pop = this.pop;
    this.pop = null;
    this.field = null;
    pop?.remove();
    this.dom.classList.remove('editing');
  }

  private finish(keep: boolean, back: boolean): void {
    const value = keep && this.field ? this.field.value.trim() : texOf(this.node);
    if (!this.pop) return;
    this.shut();
    const pos = this.getPos();
    if (pos === undefined || this.view.state.doc.nodeAt(pos)?.type.name !== NODE) return;
    const tr0 = this.view.state.tr;
    if (!value) tr0.delete(pos, pos + 1);
    else if (value !== texOf(this.node)) tr0.setNodeAttribute(pos, 'value', value);
    else this.draw(value);
    if (back) tr0.setSelection(TextSelection.near(tr0.doc.resolve(value ? pos + 1 : pos)));
    if (tr0.docChanged || back) this.view.dispatch(tr0);
    if (back) this.view.focus();
  }

  selectNode(): void {
    this.dom.classList.add('on');
    if (!byArrow) this.edit();
  }
  deselectNode(): void { this.dom.classList.remove('on'); }

  update(node: ProseNode): boolean {
    if (node.type !== this.node.type) return false;
    const changed = texOf(node) !== texOf(this.node);
    this.node = node;
    if (changed && !this.pop) this.draw(texOf(node));
    return true;
  }
  ignoreMutation(): boolean { return true; }
  destroy(): void { this.shut(); }
}

const views = new WeakMap<Element, InlineMath>();

export const inlineMathView = $prose(() => new Plugin({
  key: new PluginKey('nv-inline-math'),
  props: {
    nodeViews: {
      [NODE]: (node, view, getPos) => {
        const v = new InlineMath(node, view, getPos);
        views.set(v.dom, v);
        return v;
      },
    },
    handleKeyDown(view, e) {
      const sel = view.state.selection;
      if (e.key !== 'Enter' || !(sel instanceof NodeSelection) || sel.node.type.name !== NODE) return false;
      const dom = view.nodeDOM(sel.from);
      const formula = dom instanceof Element ? views.get(dom) : undefined;
      formula?.edit();
      return !!formula;
    },
  },
}));
