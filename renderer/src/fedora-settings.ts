// Settings › AI: who the assistant is and whether it is connected, its ready tasks, and how it behaves.
import { currentService, keyInfoOf, modelTrouble, serviceName } from './ai-services.js';
import { BUILT, aiIconHTML, aiName, aiOn, assistantHost, builtOn, cfgOf, closeFedora, paintBrand, prompts } from './fedora.js';
import type { AiSettings } from './fedora-types.js';
import { t as tr } from './i18n.js';
import { goRow, goValue, prefButton, prefSegments, prefSwitch, prefTitle, settingsCard, statusDot } from './settings-kit.js';
import type { SettingSpec } from './settings-kit.js';
import type { SettingsPage, SettingsShell } from './settings-window.js';
import { ICON, el, fa } from './ui.js';

const SPARK_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.5 4l1.6 4.4L16.5 10l-4.4 1.6L10.5 16l-1.6-4.4L4.5 10l4.4-1.6zM17.5 14.5l.8 2.2l2.2.8l-2.2.8l-.8 2.2l-.8-2.2l-2.2-.8l2.2-.8z"/></svg>';

type RuleKey = 'aiPreview' | 'aiMarks' | 'aiTabNames';
function rule(key: RuleKey, label: string, hint: string | undefined, words: string): SettingSpec {
  const host = assistantHost();
  const toggle = (): void => {
    const patch: Partial<AiSettings> = { [key]: !host.settings()[key] };
    host.updateSettings(patch);
    if (key === 'aiMarks') host.refreshViews();
  };
  return { label, hint, words, end: () => [prefSwitch(label, () => host.settings()[key], toggle)] };
}
function rules(): SettingSpec[] {
  const host = assistantHost();
  const language = tr('settings.ai.rules.lang');
  return [
    rule('aiPreview', tr('settings.ai.rules.preview'), undefined, 'diff تفاوت قبول رد'),
    rule('aiMarks', tr('settings.ai.rules.marks'), undefined, 'mark'),
    { label: language, words: 'language زبان', end: () => [prefSegments(language, [{ value: 'same', label: tr('settings.ai.rules.langSame') }, { value: 'fa', label: 'فارسی' }, { value: 'en', label: 'English' }], () => host.settings().aiLang, (aiLang) => host.updateSettings({ aiLang }))] },
    rule('aiTabNames', tr('settings.ai.rules.tabNames'), tr('settings.ai.rules.tabNamesHint'), 'rename'),
  ];
}
const switchTask = (task: string): void => {
  const { aiBuiltOff = {} } = assistantHost().settings();
  assistantHost().updateSettings({ aiBuiltOff: { ...aiBuiltOff, [task]: builtOn(task) } });
};
/** the ready tasks in the assistant's menu, as chips that turn on and off */
function taskChips(): HTMLElement {
  return el('div', { class: 'pref-card pref-tasks' }, BUILT.map(([task, name]) => {
    const chip = el('button', { class: 'pref-task', role: 'switch' });
    const paint = (): void => {
      const on = builtOn(task);
      chip.classList.toggle('on', on);
      chip.setAttribute('aria-checked', String(on));
      chip.replaceChildren(el('span', { class: 'pref-ic', html: on ? ICON.check : ICON.plus }), el('span', {}, tr(name)));
    };
    chip.addEventListener('click', () => { switchTask(task); paint(); });
    paint();
    return chip;
  }));
}

function heroCard(shell: SettingsShell): HTMLElement {
  const state = el('span', { class: 'pref-state' });
  const end = el('span', { class: 'pref-end' });
  const value = el('span', { class: 'pref-end' });
  const paint = (connected: boolean): void => {
    const trouble = connected ? modelTrouble() : null;
    const text = !connected ? tr('settings.ai.notConnectedYet')
      : trouble?.backup && trouble.why === 'day' ? tr('settings.ai.dayOverShort')
        : trouble ? tr('settings.ai.modelBad', { why: tr(`settings.ai.modelWhy.${trouble.why}`) })
          : tr('settings.ai.readyWith', { name: serviceName(currentService()) });
    state.className = `pref-state ${!connected ? 'quiet' : trouble ? 'warn' : 'ok'}`;
    state.replaceChildren(statusDot(), el('span', {}, text));
    end.replaceChildren(prefButton(tr('settings.ai.changeCharacter'), () => shell.go('ai.character')), ...(connected ? [] : [prefButton(tr('settings.ai.connectService'), () => shell.go('ai.service'), 'primary')]));
    value.replaceChildren(...(connected ? [el('span', { class: 'pref-logo-small', html: currentService().logo }), el('span', { class: 'pref-latin' }, cfgOf().model)] : [tr('settings.ai.note.none')]));
  };
  void keyInfoOf(currentService()).then((info) => paint(info.has));
  const count = prompts().length;
  return el('div', {},
    el('div', { class: 'pref-card pref-hero' }, el('span', { class: 'face', html: aiIconHTML() }), el('span', { class: 'pref-tx' }, el('b', {}, aiName()), state), end),
    el('div', { class: 'pref-card' }, goRow(tr('settings.ai.service'), [value], () => shell.go('ai.service')),
      goRow(tr('ai.prompts.myList'), [count ? tr('settings.ai.promptCount', { n: fa(count) }) : tr('settings.ai.noPrompts')], () => shell.go('ai.prompts'))));
}
function turnOn(on: boolean): void {
  assistantHost().updateSettings({ aiEnabled: on });
  if (!on) closeFedora();
  paintBrand();
}
const offPage = (shell: SettingsShell): HTMLElement => el('div', { class: 'pref-empty' }, el('b', {}, tr('settings.ai.offTitle')), el('p', {}, tr('settings.ai.offText', { name: aiName() })),
  prefButton(tr('settings.ai.turnOn'), () => { turnOn(true); shell.go('ai'); }, 'primary'));

export const aiPage = (shell: SettingsShell): SettingsPage => ({
  id: 'ai', name: tr('settings.sec.ai'), icon: SPARK_ICON, color: 'linear-gradient(135deg, #5B6CF0, #C04BD8 55%, #F0557A)', group: 'tools',
  listEnd: () => (aiOn() && modelTrouble() ? el('i', { class: 'pref-dot warn', role: 'img', 'aria-label': tr('settings.ai.needsLook') }) : null),
  view: () => ({
    title: tr('settings.sec.ai'),
    beside: prefSwitch(tr('settings.sec.ai'), aiOn, () => { turnOn(!aiOn()); shell.go('ai'); }),
    body: aiOn() ? [heroCard(shell), prefTitle(tr('settings.ai.tasks', { name: aiName() }), tr('settings.ai.tasksHint')), taskChips(), prefTitle(tr('settings.ai.tab.rules')), settingsCard(rules())] : [offPage(shell)],
  }),
  settings: () => (aiOn() ? [
    { label: tr('settings.ai.serviceAndKey'), words: 'gemini claude openai openrouter ollama key api کلید اتصال', end: () => [goValue(tr('settings.ai.serviceAndKey'), serviceName(currentService()), () => shell.go('ai.service'))] },
    { label: tr('settings.ai.mainModel'), words: 'model مدل پشتیبان', end: () => [goValue(tr('settings.ai.mainModel'), cfgOf().model || tr('settings.ai.note.none'), () => shell.go('ai.service'))] },
    { label: tr('settings.ai.char.row'), words: 'character fedora motoko 2b 9s لوگو آیکن', end: () => [goValue(tr('settings.ai.char.row'), aiName(), () => shell.go('ai.character'))] },
    { label: tr('ai.prompts.myList'), words: 'prompt skill', end: () => [goValue(tr('ai.prompts.myList'), fa(prompts().length), () => shell.go('ai.prompts'))] },
    ...rules(),
    ...BUILT.map(([task, name]): SettingSpec => ({ label: tr(name), words: 'ai fedora منوی فدورا', end: () => [prefSwitch(tr(name), () => builtOn(task), () => switchTask(task))] })),
  ] : [{ label: tr('settings.sec.ai'), words: 'ai fedora فدورا', end: () => [prefSwitch(tr('settings.sec.ai'), aiOn, () => { turnOn(true); shell.go('ai'); })] }]),
});
