// The blocks a transaction touched, so decorations are redone only there.
import type { Node as ProseNode } from '@milkdown/kit/prose/model';
import type { Transaction } from '@milkdown/kit/prose/state';
import type { Decoration, DecorationSet } from '@milkdown/kit/prose/view';
import { AddMarkStep, AttrStep, RemoveMarkStep } from '@milkdown/kit/prose/transform';

type Range = [from: number, to: number];

/** what each step changed, as ranges in the document right after that step */
function touchedBy(tr: Transaction, i: number): Range[] {
  const step = tr.steps[i];
  // bold, colour and the like leave the positions alone, so their step map is empty
  if (step instanceof AddMarkStep || step instanceof RemoveMarkStep) return [[step.from, step.to]];
  // so does another language for a code block
  if (step instanceof AttrStep) return [[step.pos, step.pos + (tr.docs[i]?.nodeAt(step.pos)?.nodeSize ?? 0)]];
  const out: Range[] = [];
  tr.mapping.maps[i]?.forEach((_a, _b, from, to) => { out.push([from, to]); });
  return out;
}

/** the top-level blocks touched by a transaction, as [from, to] in the new document */
export function changedBlocks(tr: Transaction): Range[] {
  const doc = tr.doc;
  const out: Range[] = [];
  tr.steps.forEach((_step, i) => {
    const rest = tr.mapping.slice(i + 1);
    for (const [from, to] of touchedBy(tr, i)) {
      let a = rest.map(from, -1);
      let b = rest.map(to, 1);
      a = Math.max(0, Math.min(a, doc.content.size));
      b = Math.max(a, Math.min(b, doc.content.size));
      const $a = doc.resolve(a);
      const $b = doc.resolve(b);
      const start = $a.depth ? $a.before(1) : (a > 0 && $a.nodeBefore ? a - $a.nodeBefore.nodeSize : a);
      const end = $b.depth ? $b.after(1) : ($b.nodeAfter ? b + $b.nodeAfter.nodeSize : b);
      out.push([start, end]);
    }
  });
  // one range per block: a transaction can hold hundreds of steps on the same block (e.g. renumbering
  // every item of a long list), and redoing that block once per step froze the window for many seconds
  out.sort((x, y) => x[0] - y[0]);
  const merged: Range[] = [];
  for (const r of out) {
    const last = merged[merged.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else merged.push([r[0], r[1]]);
  }
  return merged;
}

/** An edit only redoes the decorations of the blocks it touched (big files: a full rebuild per keystroke was slow). */
export function redoneWhereChanged(tr: Transaction, old: DecorationSet, decosIn: (doc: ProseNode, from: number, to: number) => Decoration[]): DecorationSet {
  if (!tr.docChanged) return old;
  let set = old.map(tr.mapping, tr.doc);
  for (const [from, to] of changedBlocks(tr)) {
    const stale = set.find(from, to, () => true).filter((d) => d.from >= from && d.to <= to);
    set = set.remove(stale).add(tr.doc, decosIn(tr.doc, from, to));
  }
  return set;
}
