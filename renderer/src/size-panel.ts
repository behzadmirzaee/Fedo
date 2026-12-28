// The «size» panel of the bottom bar: the look of the documents, changed while they are in sight.
import { lineSliders, lookSlider, widthChoice } from './look-controls.js';
import type { LookHost } from './look-controls.js';
import type { DocLook } from './settings-host.js';
import { el } from './ui.js';

/** a document that takes longer than this to show a step (ms) waits until the slider rests */
const SLOW = 60;
const REST = 150;

/** the page follows a slider; in a very long document each step takes too long for that */
function follow(update: (patch: Partial<DocLook>) => void): Pick<LookHost, 'preview' | 'apply'> {
  let cost = 0;
  let timer = 0;
  let waiting: Partial<DocLook> | null = null;
  const show = (): void => {
    clearTimeout(timer);
    if (!waiting) return;
    const patch = waiting, start = performance.now();
    waiting = null;
    update(patch);
    requestAnimationFrame(() => { setTimeout(() => { cost = performance.now() - start; }); });
  };
  return {
    preview: (patch) => {
      waiting = { ...waiting, ...patch };
      clearTimeout(timer);
      if (cost > SLOW) timer = window.setTimeout(show, REST); else show();
    },
    apply: show,
  };
}

export function sizeControls(look: Pick<LookHost, 'look' | 'usual'>, update: (patch: Partial<DocLook>) => void): HTMLElement[] {
  const host: LookHost = { ...look, ...follow(update) };
  const line = lineSliders(host);
  const { choice, hint } = widthChoice({
    isSmart: () => host.look().smartWidth,
    choose: (smartWidth) => { update({ smartWidth }); line.paint(); },
  });
  return [lookSlider(host, 'fontSize'), lookSlider(host, 'lineHeight'), el('div', { class: 'size-width' }, choice, hint), ...line.rows];
}
