import { closestFrom } from './dom.js';

/**
 * The name input is only as wide as its text, inside a wider box that looks like the field. A press on the
 * empty part of the box started a selection of the page instead: the input lost focus, the label got
 * selected and typing did nothing. A press anywhere in the box now works on the input itself, and a drag
 * from there selects its text (#37).
 */
export function fieldDragSelect(box: HTMLElement, inp: HTMLInputElement): void {
  const ctx = document.createElement('canvas').getContext('2d');
  const offsetAt = (x: number): number => {
    const r = inp.getBoundingClientRect();
    const v = inp.value;
    if (x <= r.left) return 0;
    if (x >= r.right) return v.length;
    const cs = getComputedStyle(inp);
    ctx.font = cs.font;
    const pad = parseFloat(cs.paddingLeft) || 0;
    const target = x - r.left - pad + inp.scrollLeft;
    let best = 0;
    for (let i = 1; i <= v.length; i++) {
      if (Math.abs(ctx.measureText(v.slice(0, i)).width - target) < Math.abs(ctx.measureText(v.slice(0, best)).width - target)) best = i;
    }
    return best;
  };
  box.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || e.target === inp || closestFrom(e.target, 'button')) return;
    e.preventDefault();
    inp.focus();
    const anchor = offsetAt(e.clientX);
    if (e.shiftKey) { const a = inp.selectionDirection === 'backward' ? inp.selectionEnd : inp.selectionStart; inp.setSelectionRange(Math.min(a, anchor), Math.max(a, anchor)); }
    else inp.setSelectionRange(anchor, anchor);
    const move = (ev: MouseEvent): void => {
      const f = offsetAt(ev.clientX);
      inp.setSelectionRange(Math.min(anchor, f), Math.max(anchor, f), f < anchor ? 'backward' : 'forward');
    };
    const up = () => { window.removeEventListener('mousemove', move, true); window.removeEventListener('mouseup', up, true); inp.focus(); };
    window.addEventListener('mousemove', move, true);
    window.addEventListener('mouseup', up, true);
  });
}
