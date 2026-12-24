// Settings › Writing, Files and Shortcuts: plain rows, without a state of their own.
import { langDir, t as tr } from './i18n.js';
import type { SettingsHost } from './settings-host.js';
import { drawSetting, prefButton, prefCard, prefSegments, prefStepper, prefSwitch, prefTitle, settingsCard } from './settings-kit.js';
import type { SettingSpec } from './settings-kit.js';
import type { SettingsPage } from './settings-window.js';
import type { Settings } from './types.js';
import { ICON, el, fa, kbd, rtlFirst } from './ui.js';
import type { ElementChild } from './ui.js';

const SNAPSHOT_MINUTES = { min: 1, max: 60 };

type SwitchKey = 'autoPair' | 'pasteLink' | 'plainAfterPaste' | 'spellcheck' | 'autosave' | 'restoreSession';
const switchFor = (host: SettingsHost, key: SwitchKey, label: string, changed: () => void = () => {}): HTMLElement =>
  prefSwitch(label, () => host.settings()[key], () => { const patch: Partial<Settings> = { [key]: !host.settings()[key] }; host.update(patch); changed(); });

// ---------- writing: each switch shows what it does on a word or two ----------
/** `on` parts show while the setting is on, `off` parts while it is off */
const shownOn = (...parts: ElementChild[]): HTMLElement => el('span', { class: 'when-on' }, ...parts);
const shownOff = (...parts: ElementChild[]): HTMLElement => el('span', { class: 'when-off' }, ...parts);
const caret = (): HTMLElement => el('i', { class: 'caret' });
const TYPING: readonly { key: SwitchKey; name: string; tip: string; words: string; sample: () => ElementChild[] }[] = [
  { key: 'autoPair', name: 'settings.write.autoPair', tip: 'settings.write.autoPairHint', words: 'bracket quote', sample: () => (langDir() === 'rtl' ? [el('span', {}, '«'), caret(), shownOn(el('span', {}, '»'))] : [el('span', {}, '('), caret(), shownOn(el('span', {}, ')'))]) },
  { key: 'pasteLink', name: 'settings.write.pasteLink', tip: 'settings.write.pasteLinkHint', words: 'لینک link url', sample: () => [shownOn(el('u', {}, tr('settings.write.sampleLink'))), shownOff(el('bdi', { dir: 'ltr' }, 'https://…'))] },
  { key: 'plainAfterPaste', name: 'settings.write.plainAfterPaste', tip: 'settings.write.plainAfterPasteHint', words: 'قالب ضخیم bold format', sample: () => [el('b', {}, tr('settings.write.sampleBold')), shownOn(` ${tr('settings.write.sampleNext')}`), shownOff(el('b', {}, ` ${tr('settings.write.sampleNext')}`)), caret()] },
  { key: 'spellcheck', name: 'settings.write.spellcheck', tip: 'ext.spellcheck.hint', words: 'املا غلط spell', sample: () => [el('span', { class: 'misspelt', dir: 'ltr' }, 'recieve')] },
];
const typingSettings = (host: SettingsHost): SettingSpec[] => TYPING.map(({ key, name, tip, words, sample }) => ({
  label: tr(name), tip: tr(tip), words: `${tr(tip)} ${words}`,
  end: () => {
    const box = el('span', { class: 'pref-sample', 'aria-hidden': 'true' }, sample());
    const paint = (): void => { box.classList.toggle('on', host.settings()[key]); };
    paint();
    return [box, switchFor(host, key, tr(name), paint)];
  },
}));
const newDocSettings = (host: SettingsHost): SettingSpec[] => [
  { label: tr('settings.write.dir'), hint: tr('settings.write.dirHint'), words: 'rtl ltr direction جهت راست چپ', end: () => [prefSegments(tr('settings.write.dir'), rtlFirst([
    { value: 'rtl', label: tr('dir.rtlShort'), icon: ICON.alignR }, { value: 'auto', label: tr('dir.auto'), icon: ICON.alignC }, { value: 'ltr', label: tr('dir.ltrShort'), icon: ICON.alignL },
  ]), () => host.settings().dirMode, (dirMode) => host.update({ dirMode }))] },
  { label: tr('settings.write.ext'), words: 'پسوند فرمت txt md extension', end: () => [prefSegments(tr('settings.write.ext'), [{ value: 'md', label: 'Markdown' }, { value: 'txt', label: tr('save.format.txt') }], () => host.settings().defaultExt, (defaultExt) => host.update({ defaultExt }))] },
];
export const writePage = (host: SettingsHost): SettingsPage => ({
  id: 'write', name: tr('settings.sec.write'), icon: ICON.edit, color: '#D9740A', group: 'document',
  view: () => ({ title: tr('settings.sec.write'), body: [
    prefTitle(tr('settings.write.typing')), settingsCard(typingSettings(host)),
    prefTitle(tr('settings.write.newDoc')), settingsCard(newDocSettings(host)),
  ] }),
  settings: () => [...typingSettings(host), ...newDocSettings(host)],
});

// ---------- files ----------
function recentEnd(host: SettingsHost): ElementChild[] {
  const count = el('span', { class: 'pref-quiet' });
  const clear = prefButton(tr('settings.files.clearList'), () => host.clearRecent(paint));
  const paint = (): void => {
    const { length } = host.settings().recent;
    count.textContent = length ? tr('settings.files.recentCount', { n: fa(length) }) : tr('settings.files.recentEmpty');
    clear.disabled = !length;
  };
  paint();
  return [count, clear];
}
const snapshotStepper = (host: SettingsHost): HTMLElement => prefStepper(
  () => tr('settings.files.minutes', { n: fa(host.settings().snapshotMinutes) }),
  (by) => host.update({ snapshotMinutes: Math.min(SNAPSHOT_MINUTES.max, Math.max(SNAPSHOT_MINUTES.min, host.settings().snapshotMinutes + by)) }));
const saveSettings = (host: SettingsHost): SettingSpec[] => [
  { label: tr('settings.files.autosave'), hint: tr('settings.files.autosaveHint'), words: 'autosave', end: () => [switchFor(host, 'autosave', tr('settings.files.autosave'))] },
  { label: tr('settings.files.autoSnapshot'), hint: tr('settings.files.autoSnapshotHint'), words: 'تاریخچه نسخه history version', end: () => [snapshotStepper(host)] },
];
const startSettings = (host: SettingsHost): SettingSpec[] => [
  { label: tr('settings.files.restoreSession'), words: 'session تب', end: () => [switchFor(host, 'restoreSession', tr('settings.files.restoreSession'))] },
  { label: tr('menu.file.recent'), words: 'اخیر recent', end: () => recentEnd(host) },
];
export const filesPage = (host: SettingsHost): SettingsPage => ({
  id: 'files', name: tr('settings.sec.files'), icon: ICON.save, color: '#2A9A48', group: 'document',
  view: () => ({ title: tr('settings.sec.files'), body: [
    prefTitle(tr('common.save')), settingsCard(saveSettings(host)),
    prefTitle(tr('settings.files.onStart')), settingsCard(startSettings(host)),
  ] }),
  settings: () => [...saveSettings(host), ...startSettings(host)],
});

// ---------- keyboard shortcuts ----------
type Shortcut = readonly [name: string, keys: string, tip?: string];
const KEY_GROUPS: readonly (readonly { title: string; keys: readonly Shortcut[] }[])[] = [
  [
    { title: 'settings.keys.docs', keys: [['menu.file.newTab', 'Ctrl+T'], ['menu.file.newWindow', 'Ctrl+N'], ['common.open', 'Ctrl+O'], ['menu.file.quickOpen', 'Ctrl+P'], ['sidebar.openFolder', 'Ctrl+Shift+O'], ['common.save', 'Ctrl+S'],
      ['menu.file.saveAs', 'Ctrl+Shift+S'], ['common.saveAll', 'Ctrl+Alt+S'], ['keys.closeTab', 'Ctrl+W'], ['keys.reopenClosed', 'Ctrl+Shift+T'], ['keys.renameTab', 'F2'], ['keys.nextTab', 'Ctrl+Tab']] },
    { title: 'settings.keys.ai', keys: [['keys.translateSel', 'Alt+T'], ['keys.instantTranslate', 'Alt+Double-click'], ['keys.aiAssistant', 'Ctrl+J'], ['keys.aiWholeDoc', 'Ctrl+Shift+J']] },
  ],
  [
    { title: 'settings.sec.write', keys: [['keys.find', 'Ctrl+F'], ['keys.replace', 'Ctrl+H'], ['context.copyPlain', 'Ctrl+Shift+C'], ['context.pastePlain', 'Ctrl+Shift+V'], ['editor.toolbar.strike', 'Alt+Shift+5'], ['keys.slashMenu', '/'], ['keys.openLink', 'Ctrl+Click']] },
    { title: 'settings.keys.view', keys: [['sidebar.title', 'Ctrl+Shift+L'], ['sidebar.outline', 'Ctrl+Shift+1'], ['status.sourceCode', 'Ctrl+/'], ['toolbar.history', 'Ctrl+Shift+H'], ['status.zoomIn', 'Ctrl+='], ['status.zoomOut', 'Ctrl+-'],
      ['keys.actualSize', 'Ctrl+0'], ['keys.fullscreen', 'F11'], ['settings.title', 'Ctrl+,']] },
    { title: 'settings.keys.safe', keys: [['safeMode.title', 'F8'], ['keys.safeHeading', '1, 2.1', 'keys.safeHeadingTip'], ['keys.safeHeadingStep', '← →']] },
  ],
];
const shortcut = ([name, keys, tip]: Shortcut): SettingSpec => ({ label: tr(name), tip: tip && tr(tip), words: `کلید میانبر shortcut ${keys.replaceAll('+', ' ')}`, end: () => [kbd(keys)] });
export const keysPage = (): SettingsPage => ({
  id: 'keys', name: tr('settings.sec.keys'), icon: ICON.keyboard, color: '#6E6E78', group: 'tools',
  view: () => ({ title: tr('settings.sec.keys'), body: [
    el('div', { class: 'pref-keys' }, KEY_GROUPS.map((column) => el('div', {}, column.flatMap(({ title, keys }) => [prefTitle(tr(title)), prefCard(keys.map((key) => drawSetting(shortcut(key))))])))),
  ] }),
  settings: () => KEY_GROUPS.flat().flatMap(({ keys }) => keys.map(shortcut)),
});
