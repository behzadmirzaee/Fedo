// A caption under an image is a text field: it opens on the side of what is written in it.
import { Plugin } from '@milkdown/kit/prose/state';
import { $prose } from '@milkdown/kit/utils';
import { turnField } from './field-direction.js';

/** the image block fills its field a moment after it is drawn */
const FILLED_MS = 120;

export const captionSide = $prose(() => new Plugin({
  view: (view) => {
    let timer = 0;
    const turn = (): void => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => { view.dom.querySelectorAll<HTMLInputElement>('input.caption-input').forEach(turnField); }, FILLED_MS);
    };
    turn();
    return { update: (now, before) => { if (now.state.doc !== before.doc) turn(); }, destroy: () => { window.clearTimeout(timer); } };
  },
}));
