// Settings › AI › Service and model: choosing a service, its key in a few steps, and the two models.
import {
  PRESETS, SERVICES, addressNow, checkService, cleanUrl, currentService, isWebAddress, keyInfoOf, modelTrouble, modelsNow,
  presetNow, saveKey, serviceName, swapModels, testIsDue, useModel,
} from './ai-services.js';
import type { Service } from './ai-services.js';
import { aiName, assistantHost, cfgOf } from './fedora.js';
import { t as tr } from './i18n.js';
import { modelButton } from './model-picker.js';
import { drawSetting, externalMark, prefButton, prefField, prefIconButton, prefLink, prefNote, prefTitle, redrawInPlace, statusDot } from './settings-kit.js';
import type { SettingsShell, SettingsSubPage } from './settings-window.js';
import { notice } from './notice.js';
import type { NoticeAction } from './notice.js';
import { ICON, el, fa } from './ui.js';
import type { ElementChild } from './ui.js';

const LOCK_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7.500 10V7.500a4.500 4.500 0 0 1 9 0V10M7 10h10a2.500 2.500 0 0 1 2.500 2.500v5A2.500 2.500 0 0 1 17 20H7a2.500 2.500 0 0 1-2.500-2.500v-5A2.500 2.500 0 0 1 7 10zM12 13.800v2.400"/></svg>';
const PRIVACY: Readonly<Record<Service['id'], string>> = { gemini: 'settings.ai.privacy.gemini', anthropic: 'settings.ai.privacy.claude', openai: 'settings.ai.privacy.openai', oai: 'settings.ai.privacy.oai' };

/** what is being changed although the service is connected */
type Editing = 'key' | 'address' | null;

// ---------- the services ----------
function serviceCards(infos: ReadonlyMap<Service, FedoAiKeyInfo>, redraw: (editing: Editing) => void): HTMLElement {
  const now = currentService();
  return el('div', { class: 'pref-services', role: 'radiogroup', 'aria-label': tr('settings.ai.provider') }, SERVICES.map((service) => {
    const on = service === now;
    const connected = infos.get(service)?.has ?? false;
    const pick = (): void => { assistantHost().updateSettings({ aiProvider: service.id }); redraw(null); };
    return el('button', { class: 'pref-service' + (on ? ' on' : '') + (connected ? ' ok' : ''), role: 'radio', 'aria-checked': String(on), onclick: pick },
      el('span', { class: 'logo', html: service.logo }),
      el('span', { class: 'pref-tx' }, el('b', {}, service.name || tr('settings.ai.provider.other')), el('small', {}, connected ? statusDot() : null, el('span', {}, tr(connected ? 'settings.ai.connected' : service.note)))));
  }));
}

// ---------- not connected yet: the steps ----------
function step(n: number, beside: boolean, ...content: ElementChild[]): HTMLElement {
  return el('div', { class: 'pref-step' }, el('span', { class: 'n' }, fa(n)), el('div', { class: 'c' + (beside ? ' beside' : '') }, content));
}
const stepText = (text: string, hint = ''): HTMLElement => el('p', {}, text, hint ? el('small', {}, hint) : null);

function addressStep(n: number, redraw: (editing: Editing) => void): HTMLElement {
  const host = assistantHost();
  const now = addressNow();
  const preset = presetNow();
  // another address is another service: its own key and models
  const setAddress = (url: string): void => {
    host.updateSettings({ aiBaseUrl: url, aiOaiModel: '', aiOaiFallback: '', ...(url && !PRESETS.some((x) => x.url === url) ? { aiCustomBaseUrl: url } : {}) });
    redraw(null);
  };
  const { box, input } = prefField(tr('settings.ai.baseUrl'), { value: now, placeholder: tr('settings.ai.baseUrlPh'), latin: true, wide: true });
  const typed = (): void => { const url = cleanUrl(input.value); if (url !== addressNow()) setAddress(url); };
  input.addEventListener('change', typed);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); typed(); } });
  const chip = (name: string, on: boolean, run: () => void): HTMLElement => el('button', { class: 'pref-chip' + (on ? ' on' : ''), role: 'radio', 'aria-checked': String(on), onclick: run }, name);
  // «Custom» brings back the last address of the person's own, or waits for one
  const custom = (): void => {
    const { aiCustomBaseUrl = '' } = host.settings();
    if (aiCustomBaseUrl && aiCustomBaseUrl !== now) { setAddress(aiCustomBaseUrl); return; }
    if (preset) input.value = '';
    input.focus();
  };
  return step(n, false, stepText(tr('settings.ai.chooseService')),
    el('div', { class: 'pref-chips', role: 'radiogroup', 'aria-label': tr('settings.ai.presets') }, PRESETS.map((x) => chip(x.name, x === preset, () => setAddress(x.url))), chip(tr('settings.ai.presetCustom'), !preset && now !== '', custom)), box);
}
function keySteps(service: Service, from: number, cancel: (() => void) | null, redraw: (editing: Editing) => void): HTMLElement[] {
  const keyPage = service.id === 'oai' ? presetNow()?.keyPage ?? '' : service.keyPage;
  const error = el('span', { class: 'pref-error', role: 'alert', hidden: true });
  const { box, input } = prefField(tr('settings.ai.apiKey'), { placeholder: tr('settings.ai.apiKey'), password: true, latin: true, wide: true });
  const connect = prefButton(tr('settings.ai.connect'), () => { void tryKey(); }, 'primary');
  connect.disabled = true;
  const showBad = (bad: boolean): void => { box.classList.toggle('bad', bad); error.hidden = !bad; input.setAttribute('aria-invalid', String(bad)); };
  /** a key the service turns down is not kept; without an answer (no internet) it is, and the page says so */
  const tryKey = async (): Promise<void> => {
    const key = input.value.trim();
    if (!key || connect.disabled) return;
    connect.disabled = true;
    connect.textContent = tr('settings.ai.connecting');
    const result = await checkService({ key });
    if (result.ok === false && result.kind === 'badkey') {
      error.textContent = tr('settings.ai.badKey');
      showBad(true);
      connect.disabled = false;
      connect.textContent = tr('settings.ai.connect');
      input.focus();
      return;
    }
    await saveKey(service, key);
    redraw(null);
  };
  input.addEventListener('input', () => { showBad(false); connect.disabled = !input.value.trim(); });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); void tryKey(); } });
  requestAnimationFrame(() => { if (box.isConnected) input.focus({ preventScroll: true }); });
  const get = keyPage ? [step(from, true, stepText(tr('settings.ai.getKey'), tr(service.keyHint)),
    prefButton(tr(service.id === 'gemini' ? 'settings.ai.openStudio' : 'settings.ai.openSite'), () => assistantHost().api.openUrl(keyPage), 'plain', externalMark()))] : [];
  return [...get, step(from + get.length, false, stepText(tr('settings.ai.pasteKey')), el('div', { class: 'pref-line' }, box, connect, cancel ? prefButton(tr('common.cancel'), cancel) : null), error)];
}
function setup(service: Service, editing: Editing, connected: boolean, redraw: (editing: Editing) => void): HTMLElement[] {
  const cancel = connected ? (): void => redraw(null) : null;
  const withAddress = service.id === 'oai' && editing !== 'key';
  const withKey = editing !== 'address' && (service.id !== 'oai' || isWebAddress(addressNow()));
  const steps = [...(withAddress ? [addressStep(1, redraw)] : []), ...(withKey ? keySteps(service, withAddress ? 2 : 1, cancel, redraw) : [])];
  return [
    prefTitle(tr('settings.ai.connectTo', { name: serviceName(service) }), null, editing === 'address' && cancel ? prefLink(tr('common.cancel'), cancel) : null),
    el('div', { class: 'pref-card pref-steps' }, steps),
    prefNote(LOCK_ICON, tr('settings.ai.keyNote')),
  ];
}

// ---------- connected: the state, the key and the models ----------
const WHY = { day: 'settings.ai.modelWhy.day', busy: 'settings.ai.modelWhy.busy', gone: 'settings.ai.modelWhy.gone' } as const;
/** the main model does not answer now: says so, and offers one that does */
function troubleBar(changed: () => void): HTMLElement | null {
  const trouble = modelTrouble();
  if (!trouble) return null;
  const { why, backup, good } = trouble;
  const act = (label: string, run: () => void): NoticeAction => ({ label, icon: ICON.swap, run: () => { run(); changed(); } });
  const button = backup ? act(tr('settings.ai.swapModels'), swapModels) : good ? act(tr('settings.ai.useModel', { model: good }), () => useModel('mainModel', good)) : null;
  return notice({ kind: 'warn', title: backup && why === 'day' ? tr('settings.ai.dayOver') : tr('settings.ai.modelBad', { why: tr(WHY[why]) }), className: 'pref-notice', actions: button ? [button] : [] });
}
function keyRow(service: Service, info: FedoAiKeyInfo, redraw: (editing: Editing) => void): HTMLElement {
  const row = el('div', { class: 'pref-row tall' });
  const text = (title: string, hint: string): HTMLElement => el('span', { class: 'pref-tx' }, el('span', { class: 'pref-name' }, title), el('small', {}, hint));
  const show = (): void => row.replaceChildren(text(tr('settings.ai.apiKey'), tr('settings.ai.apiKeyHint')), el('span', { class: 'pref-end' },
    el('span', { class: 'pref-latin pref-quiet' }, info.mask), prefButton(tr('settings.ai.changeKey'), () => redraw('key')), prefIconButton(tr('settings.ai.deleteKey'), ICON.trash, ask, true)));
  const remove = async (): Promise<void> => { await saveKey(service, ''); redraw(null); };
  const ask = (): void => {
    const no = prefButton(tr('common.cancel'), show);
    row.replaceChildren(text(tr('settings.ai.deleteKeyAsk'), tr('settings.ai.deleteKeyHint', { name: aiName() })), el('span', { class: 'pref-end' }, no, prefButton(tr('settings.ai.deleteKey'), () => { void remove(); }, 'danger')));
    no.focus();
  };
  show();
  return row;
}
function connection(service: Service, info: FedoAiKeyInfo, shell: SettingsShell, redraw: (editing: Editing) => void): HTMLElement[] {
  const state = el('span', { class: 'pref-state quiet', role: 'status' });
  const again = prefButton(tr('settings.ai.checkAgain'), () => { void check(false); });
  const test = prefLink(tr('settings.ai.testModels'), () => { void check(true); });
  const card = el('div', { class: 'pref-card' });
  const models = el('div', { class: 'pref-card' });
  const say = (tone: string, text: string): void => {
    state.className = `pref-state ${tone}`;
    state.replaceChildren(statusDot(), el('span', {}, text));
  };
  const statusRow = el('div', { class: 'pref-row' }, el('span', { class: 'pref-tx' }, state), el('span', { class: 'pref-end' }, again));
  const rows = [statusRow,
    service.id === 'oai' ? el('div', { class: 'pref-row tall' }, el('span', { class: 'pref-tx' }, el('span', { class: 'pref-name' }, tr('settings.ai.baseUrl')), el('small', {}, el('bdi', { dir: 'ltr' }, addressNow()))), el('span', { class: 'pref-end' }, prefButton(tr('settings.ai.changeKey'), () => redraw('address')))) : null,
    info.local ? null : keyRow(service, info, redraw)].filter((row) => row !== null);
  const paint = (): void => {
    const trouble = troubleBar(paint);
    card.replaceChildren(...(trouble ? [trouble] : []), ...rows);
    const { model, fallback } = cfgOf();
    const choice = (which: 'mainModel' | 'fallbackModel', label: string, value: string, none?: string): HTMLElement =>
      modelButton({ label, value, models: modelsNow(), none, pick: (id) => { useModel(which, id); paint(); } });
    const main = tr('settings.ai.mainModel');
    const backup = tr('settings.ai.fallbackModel');
    models.replaceChildren(
      drawSetting({ label: main, end: () => [choice('mainModel', main, model)] }),
      drawSetting({ label: backup, hint: tr('settings.ai.fallbackHint'), end: () => [choice('fallbackModel', backup, fallback, tr('settings.ai.noFallback'))] }));
    shell.refreshList();
  };
  const check = async (probe: boolean): Promise<void> => {
    say('quiet', tr(probe ? 'settings.ai.status.testing' : 'settings.ai.status.checking'));
    again.disabled = test.disabled = true;
    const result = await checkService({ probe });
    if (!state.isConnected) return;
    again.disabled = test.disabled = false;
    say(result.ok ? 'ok' : 'bad', result.text);
    paint();
  };
  paint();
  void check(testIsDue());
  return [prefTitle(tr('settings.ai.connectTo', { name: serviceName(service) })), card, prefTitle(tr('settings.ai.model'), null, test), models];
}

function servicePanel(shell: SettingsShell): HTMLElement {
  const root = el('div', {});
  let run = 0;
  const redraw = async (editing: Editing): Promise<void> => {
    const mine = ++run;
    const infos = new Map(await Promise.all(SERVICES.map(async (service) => [service, await keyInfoOf(service)] as const)));
    if (mine !== run) return;
    const service = currentService();
    const info = infos.get(service) ?? { has: false, mask: '' };
    const draw = (next: Editing): void => { void redraw(next); };
    redrawInPlace(root, [prefTitle(tr('settings.ai.provider')), serviceCards(infos, draw),
      ...(info.has && !editing ? connection(service, info, shell, draw) : setup(service, editing, info.has, draw)),
      prefNote(ICON.info, tr(info.local ? 'settings.ai.privacy.local' : PRIVACY[service.id], { name: aiName() }))]);
    shell.refreshList();
  };
  void redraw(null);
  return root;
}
export const servicePage = (shell: SettingsShell): SettingsSubPage => ({
  id: 'ai.service', parent: 'ai',
  view: () => ({ title: tr('settings.ai.service'), back: { label: tr('settings.backTo', { name: tr('settings.sec.ai') }), run: () => shell.go('ai') }, body: [servicePanel(shell)] }),
});
