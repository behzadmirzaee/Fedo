// Settings › About and updates: the app and its creator, the state of the update, and links to GitHub.
import { keepCreatorPhoto } from './creator-photo.js';
import { t as tr } from './i18n.js';
import { LOGOS } from './logos.js';
import type { SettingsHost } from './settings-host.js';
import { drawSetting, goValue, prefButton, prefCard, prefLink, prefNote, prefSwitch, prefTitle, statusDot } from './settings-kit.js';
import type { SettingSpec } from './settings-kit.js';
import type { SettingsPage } from './settings-window.js';
import type { UpdateState } from './types.js';
import { ICON, el, fa, relTime } from './ui.js';
import { checksOnOpen } from './update-check.js';

const CREATOR = 'Behzad Mirzaee';
const CREATOR_PAGE = 'https://github.com/behzadmirzaee';
const ISSUES_PAGE = `${CREATOR_PAGE}/fedo/issues`;
/** right after a check the time adds nothing; it shows once a minute has passed */
const JUST_NOW_MS = 60_000;

const api = window.api;

const numbersText = (numbers: string): string => numbers.split('.').map((part) => fa(Number(part) || 0)).join('.');
/** 3.8.0, or «3.8.0 beta 2» for 3.8.0-beta.2 */
export function versionText(version: string | null | undefined): string {
  const [numbers = '', beta] = (version ?? '').split('-beta.');
  return beta ? tr('update.betaVersion', { v: numbersText(numbers), n: numbersText(beta) }) : numbersText(numbers);
}
export const updateWaits = ({ status }: UpdateState): boolean => status === 'available' || status === 'downloading' || status === 'downloaded';

/** the page is on the screen, so it tells about a new version itself */
export const updatesPageShown = (): boolean => document.querySelector('.pref-about') !== null;

type Tone = 'ok' | 'new' | 'bad' | 'quiet';
interface UpdateLine {
  tone: Tone;
  text: string;
  end: () => HTMLElement[];
}
const notesLink = (): HTMLElement => prefLink(tr('update.releaseNotes'), () => api.updateOpenPage('notes'), { external: true });
const checkButton = (busy = false): HTMLElement => {
  const button = prefButton(tr('update.checkAgain'), () => api.updateCheck());
  button.disabled = busy;
  return button;
};
function progressBar(percent: number): HTMLElement {
  return el('span', { class: 'pref-bar', role: 'progressbar', 'aria-label': tr('update.downloading'), 'aria-valuenow': percent, 'aria-valuemin': 0, 'aria-valuemax': 100 }, el('i', { style: `width:${percent}%` }));
}
function updateLine(update: UpdateState, install: () => void): UpdateLine {
  const v = versionText(update.version);
  const percent = update.percent ?? 0;
  switch (update.status) {
    case 'checking': return { tone: 'quiet', text: tr('update.checking'), end: () => [checkButton(true)] };
    case 'available': return { tone: 'new', text: tr('update.statusAvail', { v }), end: () => [notesLink(), prefButton(tr(update.manual ? 'update.downloadPage' : 'update.downloadInstall'), () => api.updateDownload(), 'primary')] };
    case 'downloading': return { tone: 'new', text: tr('update.statusDownloading', { v, pct: fa(percent) }), end: () => [progressBar(percent)] };
    case 'downloaded': return { tone: 'new', text: tr('update.statusDownloaded', { v }), end: () => [notesLink(), prefButton(tr('update.installRestart'), install, 'primary')] };
    case 'none': {
      const checkedAt = update.checkedAt ?? 0;
      const ago = checkedAt && Date.now() - checkedAt >= JUST_NOW_MS ? relTime(checkedAt) : '';
      return { tone: 'ok', text: ago ? tr('update.statusLatestAgo', { ago }) : tr('update.statusLatest'), end: () => [checkButton()] };
    }
    case 'error':
      if (update.failedDownload && update.version) return { tone: 'bad', text: tr('update.downloadIncomplete'), end: () => [prefButton(tr('update.resumeDownload'), () => api.updateDownload(), 'primary')] };
      return { tone: 'bad', text: tr('update.statusError'), end: () => [checkButton()] };
    default: return { tone: 'quiet', text: tr('update.statusNever'), end: () => [checkButton()] };
  }
}
/** Fedo's name and version with the state of the update; while it downloads only the numbers change, so nothing blinks */
function appRow(host: SettingsHost): HTMLElement {
  const logo = LOGOS.find((x) => x.id === host.settings().logo) ?? LOGOS[0];
  const state = el('span', { role: 'status' });
  const actions = el('span', { class: 'pref-end' });
  const row = el('div', { class: 'pref-about' }, el('img', { src: logo?.url, alt: '' }),
    el('span', { class: 'pref-tx' }, el('b', {}, 'Fedo', el('span', {}, versionText(host.updates().current))), el('span', { class: 'pref-tagline' }, tr('settings.about.tagline')), state),
    actions);
  let drawn = '';
  const paint = (): void => {
    const update = host.updates();
    const { tone, text, end } = updateLine(update, host.installUpdate);
    const bar = actions.querySelector<HTMLElement>('.pref-bar i');
    const label = state.querySelector('span');
    if (drawn === update.status && bar && label) {
      label.textContent = text;
      bar.style.width = `${update.percent ?? 0}%`;
      bar.parentElement?.setAttribute('aria-valuenow', String(update.percent ?? 0));
      return;
    }
    drawn = update.status;
    state.className = `pref-state ${tone}`;
    state.replaceChildren(statusDot(), el('span', {}, text));
    actions.replaceChildren(...end());
  };
  paint();
  host.onUpdate(row, paint);
  return row;
}

type UpdateSwitch = 'updateAuto' | 'updateDownload' | 'updateInstallOnQuit' | 'updateBeta';
const updateSwitch = (host: SettingsHost, key: UpdateSwitch, label: string, hint: string): SettingSpec => ({
  label: tr(label), hint: tr(hint), words: 'update آپدیت',
  end: () => [prefSwitch(tr(label), () => !!host.settings()[key], () => host.update({ [key]: !host.settings()[key] }))],
});
/** the portable build only says that there is a new version, so it has nothing to download or install by itself */
const updateSettings = (host: SettingsHost): SettingSpec[] => [
  updateSwitch(host, 'updateAuto', 'update.autoCheck', 'update.autoCheckHint'),
  ...(host.updates().manual ? [] : [
    updateSwitch(host, 'updateDownload', 'update.bgDownload', 'update.bgDownloadHint'),
    updateSwitch(host, 'updateInstallOnQuit', 'update.installOnQuit', 'update.installOnQuitHint'),
  ]),
  updateSwitch(host, 'updateBeta', 'update.beta', 'update.betaHint'),
];
const githubLink = (label: string, words: string, run: () => unknown): SettingSpec => ({ label: tr(label), words: `github گیت‌هاب ${words}`, end: () => [prefLink(tr('settings.about.github'), run, { external: true })] });
const links = (): SettingSpec[] => [
  githubLink('settings.about.allVersions', 'release دانلود', () => api.updateOpenPage('all')),
  githubLink('settings.about.report', 'issue bug باگ feedback', () => api.openUrl(ISSUES_PAGE)),
];

function appCard(host: SettingsHost): HTMLElement {
  const photo = el('img', { alt: tr('settings.about.photo', { name: CREATOR }) });
  keepCreatorPhoto(photo);
  const github = prefLink(tr('settings.about.github'), () => api.openUrl(CREATOR_PAGE), { external: true });
  github.title = CREATOR_PAGE.replace('https://', '');
  return prefCard(
    appRow(host),
    el('div', { class: 'pref-row pref-maker' }, photo, el('span', { class: 'pref-tx' }, el('span', { class: 'pref-name' }, CREATOR), el('small', {}, tr('settings.about.role'))), github));
}

export const aboutPage = (host: SettingsHost, go: (id: string) => void): SettingsPage => ({
  id: 'about', name: tr('settings.sec.about'), icon: ICON.info, color: '#0B8C7D', group: 'about',
  listEnd: () => (updateWaits(host.updates()) ? el('i', { class: 'pref-dot', role: 'img', 'aria-label': tr('update.newReady') }) : el('span', { 'data-ink': 'latin' }, versionText(host.updates().current))),
  onOpen: () => { if (checksOnOpen(host.updates(), Date.now())) void api.updateCheck(); },
  view: () => ({ title: tr('settings.sec.about'), body: [
    appCard(host),
    prefTitle(tr('settings.sec.update')),
    prefCard(updateSettings(host).map((spec) => drawSetting(spec))),
    ...(host.updates().manual ? [prefNote(ICON.info, tr('update.portableHint'))] : []),
    prefCard(links().map((spec) => drawSetting(spec))),
    el('p', { class: 'pref-license', dir: 'ltr' }, 'Licensed under ', el('b', {}, 'Doneshe'), ' technology.'),
  ] }),
  settings: () => [
    { label: tr('settings.about.creator'), words: 'about طراح بهزاد behzad creator', end: () => [goValue(tr('settings.about.creator'), CREATOR, () => go('about'))] },
    ...updateSettings(host), ...links(),
  ],
});
