// Where the list of suggested names opens: under the name being edited, or over it when there is no room below (#244).

const GAP = 8;
const EDGE = 10;

/** Call it again when the list grows: the side is chosen for the height it has now. */
export function placeNames(list: HTMLElement, field: HTMLElement, rtl: boolean): void {
  const { left, right, top, bottom } = field.getBoundingClientRect();
  list.style.maxHeight = '';
  const { offsetWidth: width, offsetHeight: height } = list;
  const below = window.innerHeight - bottom - GAP - EDGE, above = top - GAP - EDGE;
  const isBelow = height <= below || below >= above;
  Object.assign(list.style, {
    // held by the edge next to the field, so it stays there when its height changes
    top: isBelow ? `${String(bottom + GAP)}px` : 'auto',
    bottom: isBelow ? 'auto' : `${String(window.innerHeight - top + GAP)}px`,
    left: `${String(Math.max(EDGE, Math.min(rtl ? right - width : left, window.innerWidth - width - EDGE)))}px`,
    maxHeight: `${String(Math.max(0, isBelow ? below : above))}px`,
  });
}
