// The document area is zoomed with CSS: on-screen rectangles are in screen pixels, while styles inside it are in its own.
/** how many screen pixels one CSS pixel of `el` takes */
export const zoomOf = (el: Element): number => el.currentCSSZoom || 1;
