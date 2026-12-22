// The sentence shown for a formula or diagram that can't be drawn.
import type { BlockError } from './block-errors.js';
import { t as tr } from './i18n.js';
import { fa } from './ui.js';

/** keeps a bracket or a piece of source in its own left-to-right order inside a Persian sentence */
const ltr = (s: string): string => `\u2066${s}\u2069`;

export function errorText(e: BlockError, what: 'formula' | 'diagram'): string {
  switch (e.kind) {
    case 'unclosed':
      if (e.line !== null) return tr('editor.block.errUnclosedLine', { n: fa(e.line), mark: ltr(e.mark) });
      return e.near ? tr('editor.block.errUnclosedAfter', { near: ltr(e.near) }) : tr('editor.block.errUnclosed', { mark: ltr(e.mark) });
    case 'unknown': return tr('editor.block.errUnknown', { name: ltr(e.name) });
    case 'incomplete': return tr('editor.block.errIncomplete');
    case 'line': return tr('editor.block.errLine', { n: fa(e.line) });
    case 'other': return tr(what === 'formula' ? 'editor.block.errFormula' : 'editor.block.errDiagram');
  }
}
