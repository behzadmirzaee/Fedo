// Icons that only the messages use.
const glyph = (body: string): string => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const BANG_ICON = glyph('<path d="M12 6v7.5M12 17.6h.01"/>');
export const NEWS_ICON = glyph('<path d="M12 11.2v6.6M12 6.6h.01"/>');
export const UNDO_ICON = glyph('<path d="M8.5 6L4.5 10l4 4"/><path d="M4.5 10H14a5.25 5.25 0 0 1 0 10.5h-3"/>');
export const BECOMES_ICON = glyph('<path d="M5 12h14M13.5 6.5L19 12l-5.5 5.5"/>');
