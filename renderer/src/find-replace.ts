// Replacing what the find card found, and the ready-made fixes in its menu.
import { undo as undoSource } from '@codemirror/commands';
import { undo } from '@milkdown/kit/prose/history';
import type { DocumentHost } from './document-host.js';
import { docOf } from './document-text.js';
import { getView } from './editor.js';
import { countInText, countOf, engineFor, findField, replaceField } from './find-search.js';
import type { FindParts, FindSearch } from './find-search.js';
import { t as tr } from './i18n.js';
import { shortcutText } from './mac-keys.js';
import { askPreset, askReplaceAll, matchCount } from './questions.js';
import { quickFixMenu } from './quick-fixes.js';
import type { QuickFix } from './quick-fixes.js';
import { buildRegex, pmApplyEdits, pmCollectEdits, pmSamples } from './search.js';
import { tabTitle } from './tab-name.js';
import { toast, undoAction } from './toast.js';
import type { Tab } from './types.js';
import { ICON, fa } from './ui.js';

const undoEachText = (): string => tr('find.undoPerDoc', { key: shortcutText('Ctrl+Z') });

export interface FindReplace {
  replaceOne(): void;
  replaceAllText(): Promise<void>;
  /** the rows of the menu with the ready-made fixes */
  presetItems(): unknown[];
  /** the document changed: the offer to take a replacement back may be over */
  textChanged(t: Tab): void;
}

export function createFindReplace(host: Pick<DocumentHost, 'tabs' | 'active' | 'settings' | 'update' | 'setMode'>, search: FindSearch, parts: FindParts): FindReplace {
  function guardLocked(): boolean {
    const t = search.target();
    if (t && t.locked) { parts.showLockedToast(); return true; }
    return false;
  }
  function replaceOne(): void {
    if (guardLocked()) return;
    const e = engineFor(search.target());
    if (!e) return;
    if (!e.info().count) { search.run(); if (!e.info().count) return; }
    if (e.info().current < 0) { e.step(1); search.updateCount(); return; }
    e.replaceCurrent(replaceField().value);
    search.updateCount();
  }
  /** the toast that offers to take a replacement back, for as long as nothing else changed in the document */
  let replaced: { t: Tab; doc: unknown; node: HTMLElement } | null = null;
  function announceReplaced(t: Tab, text: string): void {
    parts.focusEditor(t); // Ctrl+Z works only with the editor focused
    const doc = docOf(t);
    const node = toast(text, 'ok', { actions: [undoAction(() => {
      if (!host.tabs().includes(t)) return;
      parts.activateTab(t.id);
      if (docOf(t) !== doc) { toast(undoEachText(), 'info'); return; }
      if (t.mode === 'source') undoSource(t.cm); else { const view = getView(t.crepe); undo(view.state, view.dispatch); }
      search.updateCount();
      parts.focusEditor(t);
    }, ['Ctrl', 'Z'])] });
    replaced = { t, doc, node };
  }
  async function replaceAllText(): Promise<void> {
    const q = findField().value;
    if (!q) return;
    search.run();
    const r = replaceField().value;
    const withHits = search.searchedTabs().filter((t) => countOf(t) > 0);
    if (!withHits.length) { toast(tr('find.nothingFound'), 'info', { icon: ICON.search }); return; }
    if (search.scope === 'doc' || withHits.length === 1) {
      if (guardLocked()) return;
      const e = engineFor(withHits[0]);
      if (!await askReplaceAll({ from: q, to: r, docs: [{ name: tabTitle(withHits[0]), count: e.info().count }], locked: [] })) return;
      const done = e.replaceAll(r);
      search.updateCount();
      announceReplaced(withHits[0], tr(r ? 'find.replacedToast' : 'find.deletedToast', { n: fa(done) }));
      return;
    }
    const open = withHits.filter((t) => !t.locked), locked = withHits.filter((t) => t.locked);
    if (!open.length) { parts.showLockedToast(); return; }
    if (!await askReplaceAll({ from: q, to: r, docs: open.map((t) => ({ name: tabTitle(t), count: countOf(t) })), locked: locked.map(tabTitle) })) return;
    let done = 0;
    for (const t of open) done += engineFor(t).replaceAll(r);
    search.updateCount();
    parts.focusEditor(search.target());
    toast(tr(r ? 'find.replacedDocsToast' : 'find.deletedDocsToast', { n: fa(done), d: fa(open.length) }), 'ok', { sub: undoEachText() });
  }
  // each ready-made action shows how many places it would touch, before anything is applied
  function presetCount(t: Tab, p: QuickFix): number | null {
    try {
      if ('find' in p) { const re = buildRegex({ text: p.find }); return re ? countInText(t.md, re) : 0; }
      if (t.mode === 'source') return null;
      return pmCollectEdits(getView(t.crepe), p.rule).length;
    } catch { return null; }
  }
  /** Tabs a preset works on: the current document, or every open one that isn't in safe mode. */
  const presetTabs = (): Tab[] => (search.scope === 'all' ? host.tabs().filter((t) => !t.locked) : [search.target()].filter((t) => t !== undefined));
  function presetItems(): unknown[] {
    const list = presetTabs();
    return quickFixMenu({
      countOf: (fix) => {
        const counts = list.map((t) => presetCount(t, fix));
        return counts.every((c) => c == null) ? null : counts.reduce((a, c) => a + (c || 0), 0);
      },
      matches: matchCount,
      run: (fix) => { void runPreset(fix); },
      isPersianOpen: () => host.settings().persianFixes,
      togglePersian: () => host.update({ persianFixes: !host.settings().persianFixes }),
      note: tr(search.scope === 'all' ? 'find.presetsScopeNote' : 'find.presetsNote'),
    });
  }
  async function runPreset(p: QuickFix): Promise<void> {
    const list = presetTabs();
    if (!list.length) return;
    if ('find' in p) {
      findField().value = p.find;
      search.run();
      const n = search.searchedTabs().reduce((a, t) => a + countOf(t), 0);
      toast(n ? tr('find.foundNamed', { n: fa(n), name: p.name || p.find }) : tr('find.notFoundNamed', { name: p.name || p.find }), 'info', { icon: ICON.search });
      return;
    }
    if (search.scope === 'doc' && guardLocked()) return;
    const owner = search.target();
    if (search.scope === 'doc' && owner.mode === 'source') { host.setMode(owner, 'wysiwyg'); toast(tr('find.switchedToLive'), 'info'); }
    const jobs = list.filter((t) => t.mode !== 'source').map((t) => ({ t, edits: pmCollectEdits(getView(t.crepe), p.rule) })).filter((j) => j.edits.length);
    const n = jobs.reduce((a, j) => a + j.edits.length, 0);
    if (!n) { toast(tr('find.presetNone'), 'info', { icon: ICON.search }); return; }
    if (!await askPreset(n, p, p.unseen ? [] : pmSamples(getView(jobs[0].t.crepe), jobs[0].edits))) return;
    for (const j of jobs) pmApplyEdits(getView(j.t.crepe), j.edits);
    search.run();
    const text = tr('find.fixedToast', { n: matchCount(n) });
    if (jobs.length === 1) announceReplaced(jobs[0].t, text);
    else { parts.focusEditor(owner); toast(text, 'ok', { sub: undoEachText() }); }
  }
  function textChanged(t: Tab): void {
    if (replaced?.t !== t || docOf(t) === replaced.doc) return;
    replaced.node.remove();
    replaced = null;
  }
  return { replaceOne, replaceAllText, presetItems, textChanged };
}
