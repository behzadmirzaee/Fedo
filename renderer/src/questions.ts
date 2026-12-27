// What Fedo asks before it saves, replaces, overwrites or closes: the texts and the rows of each question.
import { modal } from './dialog.js';
import type { DialogButton } from './dialog.js';
import { fileName, fileRow, messageCard, messageRow, rowChip, rowEnd } from './file-row.js';
import { t as tr } from './i18n.js';
import { BECOMES_ICON } from './message-icons.js';
import type { ElementChild } from './ui.js';
import type { TextChange } from './text-fixes.js';
import { ICON, basename, dirname, el, fa, faClock, faDayRel, kbd } from './ui.js';

/** a document as the questions name it */
export interface NamedDoc {
  name: string;
  path: string | null;
}
export type SaveAnswer = 'discard' | 'save' | null;

const cancel = <V>(value: V): DialogButton<V> => ({ label: tr('common.cancel'), value });
const docRow = ({ name, path }: NamedDoc, end?: ElementChild): HTMLElement =>
  (path ? fileRow(name, dirname(path), end) : messageRow({ icon: ICON.file, name: fileName(name), sub: tr('recent.onlyInFedo'), end }));
const docRows = (docs: NamedDoc[]): HTMLElement => messageCard(...docs.map((doc) => docRow(doc, docs.length === 1 ? rowChip(tr('dialog.unsaved.chip')) : null)));

// ---------- work that could not be kept ----------
const saveButtons = (without: string, save: string): DialogButton<SaveAnswer>[] =>
  [{ label: without, value: 'discard', danger: true, aside: true }, cancel<SaveAnswer>(null), { label: save, value: 'save', primary: true }];

export const askBeforeClosingTab = (doc: NamedDoc): Promise<SaveAnswer> => modal({
  title: tr('dialog.unsaved.saveOneTitle', { name: doc.name }), text: tr('dialog.unsaved.loseChanges'), body: docRows([doc]),
  buttons: saveButtons(tr('common.dontSave'), tr('common.save')),
});
export const askBeforeQuitting = (docs: NamedDoc[]): Promise<SaveAnswer> => modal({
  title: docs.length === 1 ? tr('dialog.unsaved.saveOneTitle', { name: docs[0]?.name ?? '' }) : tr('dialog.unsaved.manyTitle', { n: fa(docs.length) }),
  text: tr(docs.length === 1 ? 'dialog.unsaved.loseChanges' : 'dialog.unsaved.quitText'), body: docRows(docs),
  buttons: saveButtons(tr('common.closeWithoutSaving'), tr(docs.length > 1 ? 'common.saveAll' : 'common.save')),
});
export const askBeforeInstalling = (docs: NamedDoc[], version: string): Promise<SaveAnswer> => modal({
  title: tr('update.saveBeforeInstallTitle'), text: tr('update.saveBeforeInstallText', { v: version }), body: docRows(docs),
  buttons: saveButtons(tr('update.installWithoutSaving'), tr('update.saveAndInstall')),
});

// ---------- files ----------
/** true: the new version is loaded; `where` it was saved: in another program, or in another window of Fedo */
export const askMineOrNew = (name: string, savedAt: number, where: 'program' | 'window' = 'program'): Promise<boolean | null> => modal<boolean | null>({
  title: tr(where === 'window' ? 'dialog.external.titleWindow' : 'dialog.external.title', { name }), text: tr('dialog.external.text'),
  body: messageCard(
    messageRow({ icon: ICON.edit, name: tr('dialog.external.mine'), sub: tr('dialog.external.mineHint') }),
    messageRow({ icon: ICON.refresh, name: tr('dialog.external.new'), sub: tr(where === 'window' ? 'dialog.external.newHintWindow' : 'dialog.external.newHint'), end: savedAt ? rowEnd(faClock(savedAt)) : null })),
  buttons: [{ label: tr('dialog.external.keepMine'), value: false }, { label: tr('dialog.external.loadDisk'), value: true, primary: true }],
});
/** true: the files that are there already are replaced; `isOpen` says which have a tab of their own, which goes then */
export function askOverwrite(paths: string[], isOpen: (path: string) => boolean): Promise<boolean | null> {
  const [first = ''] = paths;
  const many = paths.length > 1;
  const kindOf = (path: string): string => (/\.([^.\\/]+)$/.exec(path)?.[1] ?? '').toUpperCase();
  const openChip = (path: string): ElementChild => (isOpen(path) ? rowChip(tr('save.openInTab')) : null);
  return modal<boolean | null>({
    title: many ? tr('save.existsMany', { n: fa(paths.length) }) : tr('save.existsOne'),
    text: tr(many ? 'save.overwriteManyText' : 'save.overwriteText'),
    body: many ? messageCard(...paths.map((path) => messageRow({ icon: ICON.file, name: fileName(basename(path)), sub: kindOf(path), end: openChip(path) }))) : messageCard(fileRow(basename(first), dirname(first), openChip(first))),
    buttons: [{ label: tr('save.chooseOtherName'), value: false }, { label: tr(many ? 'save.overwriteMany' : 'save.overwrite'), value: true, danger: true }],
  });
}
/** a link leads to a file that may be a program, or to another computer */
export const askOpenFile = (path: string, onNetwork: boolean): Promise<'open' | 'folder' | null> => modal<'open' | 'folder' | null>({
  title: tr('link.ask.title', { name: basename(path) }), text: tr(onNetwork ? 'link.ask.network' : 'link.ask.program'), body: messageCard(fileRow(basename(path), dirname(path))),
  buttons: [{ label: tr('common.open'), value: 'open', danger: true, aside: true }, cancel(null), ...(onNetwork ? [] : [{ label: tr('file.showInFolder'), value: 'folder' as const, primary: true }])],
});
/** the new list, or null to leave it as it was; `standard` is what the reset button brings back */
export async function askNamePresets(now: readonly string[], standard: readonly string[]): Promise<string[] | null> {
  const list = el('textarea', { class: 'dialog-input', dir: 'auto', rows: 7, spellcheck: 'false', 'aria-label': tr('save.presetsTitle') });
  list.value = now.join('\n');
  const answer = await modal<'reset' | 'save' | null>({ title: tr('save.presetsTitle'), text: tr('save.presetsText'), body: list,
    buttons: [{ label: tr('common.resetDefault'), value: 'reset', aside: true }, cancel<'reset' | 'save' | null>(null), { label: tr('common.save'), value: 'save', primary: true }] });
  if (answer === 'reset') return [...standard];
  return answer === 'save' ? list.value.split('\n') : null;
}

// ---------- find and replace ----------
const word = (text: string, gone = false): HTMLElement => el('span', { class: 'msg-word' + (gone ? ' gone' : ''), dir: 'auto' }, text);
const becomesRow = (from: string, to: string): HTMLElement => el('div', { class: 'msg-row words' }, ...(to ? [word(from), el('span', { class: 'ic', html: BECOMES_ICON }), word(to)] : [word(from, true)]));
const becomes = (from: string, to: string): HTMLElement => messageCard(becomesRow(from, to));
const applyButtons = (label: string, danger: boolean): DialogButton<boolean>[] => [cancel(false), { label, value: true, primary: !danger, danger }];

/** «1 match», «3 matches» */
export const matchCount = (count: number): string => tr(count === 1 ? 'find.oneItem' : 'find.nItems', { n: fa(count) });

export interface Replacement {
  from: string;
  /** empty: the matches are deleted */
  to: string;
  docs: { name: string; count: number }[];
  /** in safe mode, so they stay as they are */
  locked: string[];
}
export function askReplaceAll({ from, to, docs, locked }: Replacement): Promise<boolean> {
  const total = fa(docs.reduce((sum, doc) => sum + doc.count, 0));
  const [only] = docs;
  const buttons = applyButtons(tr(to ? 'find.replaceAllBtn' : 'find.deleteAllBtn'), !to);
  if (docs.length === 1 && only && !locked.length) {
    return modal({ title: tr(to ? 'find.replaceAllTitle' : 'find.deleteAllTitle', { n: total }), text: tr('find.inDoc', { name: only.name }), body: becomes(from, to), buttons });
  }
  const list = messageCard(
    ...docs.map((doc) => messageRow({ icon: ICON.file, name: fileName(doc.name), end: rowEnd(tr('find.nItems', { n: fa(doc.count) })) })),
    ...locked.map((name) => messageRow({ icon: ICON.lock, name: fileName(name), sub: tr('find.lockedSkipped') })));
  const [before = '', after = ''] = tr('find.undoPerDoc').split('{key}');
  return modal({ title: tr(to ? 'find.replaceAllDocsTitle' : 'find.deleteAllDocsTitle', { n: total, d: fa(docs.length) }), text: [before, kbd('Ctrl+Z'), after], body: [becomes(from, to), list], buttons });
}
/** `changes`: the first of what would change in the document; none when it cannot be seen */
export function askPreset(count: number, { label, sample }: { label: string; sample: string }, changes: readonly TextChange[]): Promise<boolean> {
  const isPair = sample.split(/\s[←→]\s/).length === 2;
  return modal({ title: tr('find.fixTitle', { n: matchCount(count) }), text: isPair ? label : tr('find.presetText', { label, sample }), body: changes.length ? messageCard(...changes.map(({ from, to }) => becomesRow(from, to))) : [], buttons: applyButtons(tr('find.applyAll'), false) });
}

// ---------- versions ----------
export interface NamedVersion {
  time: number;
  label?: string;
  kind: string;
}
function versionRow({ time, label, kind }: NamedVersion): HTMLElement {
  return messageCard(messageRow({ icon: ICON.history, name: [el('bdi', {}, faDayRel(time)), ' · ', el('bdi', {}, faClock(time))], sub: label ? fileName(label) : kind }));
}
export const askVersionName = (): Promise<string | null> => modal({
  title: tr('history.manualTitle'), input: { label: tr('history.manualLabel'), value: '', placeholder: tr('history.manualPrompt') },
  buttons: [cancel(null), { label: tr('common.save'), primary: true }],
});
export const askNewVersionName = (version: NamedVersion): Promise<string | null> => modal({
  title: tr('history.labelTitle'), body: versionRow({ ...version, label: '' }), input: { label: tr('history.label'), value: version.label ?? '' },
  buttons: [cancel(null), { label: tr('common.save'), primary: true }],
});
export const askRestoreVersion = (version: NamedVersion): Promise<boolean> => modal({
  title: tr('history.restoreTitle'), text: tr('history.restoreText'), body: versionRow(version), buttons: [cancel(false), { label: tr('common.restore'), value: true, primary: true }],
});
export const askDeleteVersion = (version: NamedVersion): Promise<boolean> => modal({
  title: tr('history.deleteTitle'), text: tr('history.deleteText'), body: versionRow(version), buttons: [cancel(false), { label: tr('common.delete'), value: true, danger: true }],
});
