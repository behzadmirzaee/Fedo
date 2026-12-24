// Right-click menu of a drawn formula or diagram: its source is hidden, so copying it lives here.
import { codeBlockAt } from './code-block.js';
import { closestFrom } from './dom.js';
import { t as tr } from './i18n.js';
import { toast } from './toast.js';
import { ICON, showMenu } from './ui.js';

/** true when the click was on a drawn block and its menu opened */
export function openDrawnBlockMenu(e: MouseEvent, locked: boolean): boolean {
  if (closestFrom(e.target, '.cm-editor')) return false;
  const dom = closestFrom(e.target, '.milkdown-code-block');
  const block = dom ? codeBlockAt(dom) : undefined;
  if (!block || !block.source) return false;
  const formula = block.kindNow === 'latex';
  if (!formula && block.kindNow !== 'mermaid') return false;
  const copy = (): void => {
    void navigator.clipboard.writeText(block.source).then(() => { toast(tr('editor.block.sourceCopied'), 'ok'); });
  };
  showMenu([
    { icon: ICON.copy, label: tr(formula ? 'editor.formula.copySource' : 'editor.diagram.copySource'), run: copy },
    locked ? null : { icon: ICON.code, label: tr(formula ? 'editor.formula.edit' : 'editor.diagram.edit'), run: () => { block.open(); } },
    locked ? null : 'sep',
    locked ? null : { icon: ICON.trash, label: tr('editor.block.remove'), danger: true, run: () => { block.remove(); } },
  ].filter(Boolean), e.clientX, e.clientY);
  return true;
}
