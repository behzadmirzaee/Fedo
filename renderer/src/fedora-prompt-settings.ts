// Settings › AI › My prompts and skills: the list, and the forms to write one, add an example and read an imported file.
import { MAX_BAR, MAX_FILE, OUTPUTS, PROMPT_ICONS, TOKENS, copyPrompt, descOf, isSkill, newPrompt, promptIcon, skillFromMd, skillToMd, tokenLabel } from './fedora-prompts.js';
import { S, aiName, assistantHost, barPrompts, prompts, savePrompts } from './fedora.js';
import type { Prompt, PromptExample, PromptFile } from './fedora-types.js';
import { langLocale, t as tr } from './i18n.js';
import { drawSetting, prefButton, prefCard, prefField, prefIconButton, prefLink, prefNote, prefSegments, prefSwitch, prefTitle } from './settings-kit.js';
import type { SettingsShell, SettingsSubPage, SettingsView } from './settings-window.js';
import { modal } from './dialog.js';
import { ICON, el, fa } from './ui.js';
import type { ElementChild } from './ui.js';

const NAME_LENGTH = 40;
const DESC_LENGTH = 90;

const count = (text: string): string => fa(text.trim().split(/\s+/).filter(Boolean).length);
const kilobytes = (text: string): string => (text.length / 1024).toLocaleString(langLocale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const fileName = (path: string): string => path.replace(/^.*[\\/]/, '');
const tag = (p: Prompt): HTMLElement => el('span', { class: 'pref-tag' + (isSkill(p) ? ' skill' : '') }, tr(isSkill(p) ? 'ai.skill' : 'ai.prompt'));
const actions = (...buttons: ElementChild[]): HTMLElement => el('div', { class: 'pref-actions' }, buttons);
const chooseFiles = (): Promise<string[]> => assistantHost().api.openDialog().catch(() => []);
/** the text of a file, or null with a word about why not */
async function readText(path: string): Promise<string | null> {
  try { return (await assistantHost().api.readFile(path)).content; } catch {
    assistantHost().toast(tr('ai.prompts.readErr'), 'err');
    return null;
  }
}

// ---------- the list ----------
function promptRow(p: Prompt, shell: SettingsShell): HTMLElement {
  const isOn = (): boolean => prompts().find((x: Prompt) => x.id === p.id)?.on !== false;
  const row = el('div', { class: 'pref-row tall pref-prompt' + (isOn() ? '' : ' off') });
  const toggle = (): void => {
    const on = !isOn();
    savePrompts(prompts().map((x: Prompt) => (x.id === p.id ? { ...x, on } : x)));
    row.classList.toggle('off', !on);
  };
  row.append(el('span', { class: 'picture', html: S(promptIcon(p.icon)) }),
    el('span', { class: 'pref-tx' }, el('span', { class: 'pref-name' }, p.name, tag(p)), el('small', {}, el('bdi', {}, descOf(p)))),
    el('span', { class: 'pref-end' }, prefIconButton(tr('ai.prompt.editName', { name: p.name }), ICON.edit, () => shell.show(promptForm(shell, copyPrompt(p), true)), true), prefSwitch(p.name, isOn, toggle)));
  return row;
}
async function importSkill(shell: SettingsShell): Promise<void> {
  const [path] = await chooseFiles();
  const text = path ? await readText(path) : null;
  if (path && text !== null) shell.show(importView(shell, skillFromMd(text, path)));
}
function listView(shell: SettingsShell): SettingsView {
  const list: Prompt[] = prompts();
  const create = (): HTMLElement => prefButton(tr('ai.prompts.new'), () => shell.show(promptForm(shell, newPrompt(), false)), list.length ? 'primary' : 'plain');
  return {
    title: tr('ai.prompts.myList'),
    back: { label: tr('settings.backTo', { name: tr('settings.sec.ai') }), run: () => shell.go('ai') },
    body: [
      prefCard(list.length ? list.map((p) => promptRow(p, shell)) : drawSetting({ label: tr('ai.prompts.emptyTitle'), hint: tr('settings.ai.promptsHint'), end: () => [create()] })),
      actions(list.length ? create() : null, prefButton(tr('ai.prompts.importSkill'), () => importSkill(shell))),
    ],
  };
}

// ---------- the instruction: text with chips for the selection, the document and its name ----------
interface InstructionBox {
  box: HTMLElement;
  read: () => string;
  insert: (token: string) => void;
}
function instructionBox(text: string): InstructionBox {
  const box = el('div', { class: 'fd-instr', contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': tr('ai.prompt.instruction'), dir: 'auto', spellcheck: 'false', 'data-ph': tr('ai.prompt.instrPh') });
  const chip = (token: string): HTMLElement => el('span', { class: 'fd-tok', contenteditable: 'false', 'data-tok': token }, tokenLabel(token));
  const paintEmpty = (): void => { box.classList.toggle('empty', !box.textContent.trim() && !box.querySelector('.fd-tok')); };
  for (const part of text.split(/(\{\{\w+\}\})/)) {
    const token = /^\{\{(\w+)\}\}$/.exec(part)?.[1];
    if (token && TOKENS.some(([name]) => name === token)) box.append(chip(token));
    else part.split('\n').forEach((line, i) => box.append(...(i ? [el('br')] : []), line));
  }
  const read = (): string => {
    let out = '';
    const walk = (node: Node): void => node.childNodes.forEach((child) => {
      if (child instanceof HTMLElement && child.dataset.tok) out += `{{${child.dataset.tok}}}`;
      else if (child instanceof HTMLBRElement) out += '\n';
      else if (child instanceof HTMLElement) {
        if (child.nodeName === 'DIV' && out && !out.endsWith('\n')) out += '\n';
        walk(child);
      } else out += child.nodeValue ?? '';
    });
    walk(box);
    return out.replace(/\u00a0/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  };
  const insert = (token: string): void => {
    box.focus();
    const selection = getSelection();
    let range = selection?.rangeCount && box.contains(selection.getRangeAt(0).startContainer) ? selection.getRangeAt(0) : null;
    if (!range) {
      range = document.createRange();
      range.selectNodeContents(box);
      range.collapse(false);
    }
    range.deleteContents();
    const space = document.createTextNode(' ');
    range.insertNode(space);
    range.insertNode(chip(token));
    range.setStartAfter(space);
    range.collapse(true);
    selection?.removeAllRanges();
    selection?.addRange(range);
    paintEmpty();
  };
  box.addEventListener('input', paintEmpty);
  box.addEventListener('paste', (e) => {
    e.preventDefault();
    document.execCommand('insertText', false, e.clipboardData?.getData('text/plain') ?? '');
  });
  box.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); document.execCommand('insertLineBreak'); }
    if (e.key !== 'Escape') e.stopPropagation();
  });
  paintEmpty();
  return { box, read, insert };
}

// ---------- writing a prompt ----------
function skillParts(p: Prompt, addExample: () => void, editExample: (i: number) => void, addFiles: () => void, redraw: () => void): HTMLElement[] {
  const row = (title: ElementChild, meta: string, ...end: HTMLElement[]): HTMLElement => el('div', { class: 'pref-row tall' }, el('span', { class: 'pref-tx' }, el('span', { class: 'pref-name' }, title), el('small', {}, meta)), el('span', { class: 'pref-end' }, end));
  const remove = (label: string, run: () => void): HTMLElement => prefIconButton(label, ICON.trash, () => { run(); redraw(); }, true);
  const example = (x: PromptExample, i: number): HTMLElement => row(tr('ai.example.num', { n: fa(i + 1) }) + (x.title ? ` · ${x.title}` : ''), tr('ai.example.counts', { input: count(x.input), output: count(x.output) }),
    prefIconButton(tr('ai.example.edit'), ICON.edit, () => editExample(i), true), remove(tr('ai.example.delete'), () => p.examples.splice(i, 1)));
  const file = (f: PromptFile, i: number): HTMLElement => row(el('bdi', { dir: 'ltr' }, f.name), tr('ai.refFile.meta', { kb: kilobytes(f.text) }), remove(tr('ai.refFile.delete'), () => p.files.splice(i, 1)));
  const none = (text: string): HTMLElement => prefCard(el('div', { class: 'pref-row pref-quiet' }, el('span', { class: 'pref-tx' }, text)));
  return [
    prefTitle(tr('ai.example.section'), null, prefLink(tr('ai.example.new'), addExample)),
    p.examples.length ? prefCard(p.examples.map(example)) : none(tr('ai.example.emptyHint', { name: aiName() })),
    prefTitle(tr('ai.refFile.section'), null, prefLink(tr('ai.refFile.add'), addFiles)),
    p.files.length ? prefCard(p.files.map(file)) : none(tr('ai.refFile.emptyHint')),
    prefNote(ICON.info, tr('ai.skill.sentNote')),
  ];
}
/** `p` is a copy that the form changes; it is kept only by «Save» */
function promptForm(shell: SettingsShell, p: Prompt, saved: boolean, withSkill: boolean = isSkill(p)): SettingsView {
  const host = assistantHost();
  const toList = (): void => shell.go('ai.prompts');
  const name = prefField(tr('ai.prompt.name'), { value: p.name, placeholder: tr('ai.prompt.namePh'), maxLength: NAME_LENGTH });
  const desc = prefField(tr('ai.prompt.desc'), { value: p.desc, placeholder: tr('ai.prompt.optional'), maxLength: DESC_LENGTH });
  const instruction = instructionBox(p.text);
  const keepTyped = (): void => { Object.assign(p, { name: name.input.value.trim(), desc: desc.input.value.trim(), text: instruction.read() }); };
  const again = (skill = withSkill): void => { keepTyped(); shell.show(promptForm(shell, p, saved, skill)); };
  const example = (i: number): void => { keepTyped(); shell.show(exampleForm(shell, p, saved, i)); };

  const icons = el('div', { class: 'pref-icons small', role: 'radiogroup', 'aria-label': tr('settings.ai.char.icon') });
  const paintIcons = (): void => icons.replaceChildren(...Object.entries(PROMPT_ICONS).map(([id, path]) =>
    el('button', { class: 'pref-icon' + (p.icon === id ? ' on' : ''), role: 'radio', 'aria-checked': String(p.icon === id), 'aria-label': id, html: S(path), onclick: () => { p.icon = id; paintIcons(); } })));
  paintIcons();

  const addFiles = async (): Promise<void> => {
    for (const path of await chooseFiles()) {
      const text = await readText(path);
      if (text !== null && text.length > MAX_FILE) host.toast(tr('ai.refFile.tooBig'), 'warn');
      else if (text !== null) p.files.push({ name: fileName(path), text });
    }
    again();
  };
  const save = (): void => {
    keepTyped();
    if (!p.name) { host.toast(tr('ai.prompt.errNoName'), 'warn'); name.input.focus(); return; }
    if (!p.text) { host.toast(tr('ai.prompt.errNoText'), 'warn'); instruction.box.focus(); return; }
    if (p.inBar && barPrompts().filter((x: Prompt) => x.id !== p.id).length >= MAX_BAR) { host.toast(tr('ai.prompt.errMaxBar', { max: fa(MAX_BAR) }), 'warn'); return; }
    savePrompts(saved ? prompts().map((x: Prompt) => (x.id === p.id ? p : x)) : [...prompts(), p]);
    toList();
  };
  const remove = async (): Promise<void> => {
    const sure = await modal({ title: tr('ai.prompt.delTitle', { name: p.name }), text: tr('ai.prompt.delBody'), buttons: [{ label: tr('common.cancel'), value: false }, { label: tr('common.delete'), value: true, danger: true }] });
    if (!sure) return;
    savePrompts(prompts().filter((x: Prompt) => x.id !== p.id));
    toList();
  };
  const exportFile = async (): Promise<void> => {
    keepTyped();
    const path = await host.api.saveDialog(`${p.name || tr('ai.skill')}.md`).catch(() => null);
    if (!path) return;
    await host.api.writeFile(path, skillToMd({ ...p, name: p.name || tr('ai.skill') }));
    host.toast(tr('ai.skill.exported'), 'ok', { sub: tr('ai.skill.exportedHint') });
  };

  const tokens = el('span', { class: 'pref-tokens' }, tr('ai.prompt.insert'), TOKENS.map(([token, label]) => {
    const button = el('button', { class: 'fd-tok btn', onclick: () => instruction.insert(token) }, tr(label));
    // the caret stays where it is in the instruction
    button.addEventListener('mousedown', (e) => e.preventDefault());
    return button;
  }));
  const inBar = tr('ai.prompt.inBar');
  return {
    title: saved ? p.name || tr('ai.prompt') : tr('ai.prompts.new'),
    beside: isSkill(p) ? tag(p) : undefined,
    back: { label: tr('settings.backTo', { name: tr('ai.prompts.myList') }), run: toList },
    body: [
      prefCard(drawSetting({ label: tr('ai.prompt.name'), end: () => [name.box] }), drawSetting({ label: tr('ai.prompt.desc'), hint: tr('ai.prompt.descHint'), end: () => [desc.box] }), drawSetting({ label: tr('settings.ai.char.icon'), end: () => [icons] })),
      prefTitle(tr('ai.prompt.instruction'), null, tokens),
      el('div', { class: 'pref-card pref-writing' }, instruction.box),
      prefCard(
        drawSetting({ label: tr('ai.prompt.output'), hint: tr('ai.prompt.outputHint'), end: () => [prefSegments(tr('ai.prompt.output'), OUTPUTS.map(([value, label]) => ({ value, label: tr(label) })), () => p.output, (output) => { p.output = output; })] }),
        withSkill ? null : drawSetting({ label: tr('ai.prompt.addSkillRow'), hint: tr('ai.prompt.addSkillHint'), end: () => [prefButton(tr('ai.prompt.addBtn'), () => again(true))] }),
        drawSetting({ label: inBar, hint: tr('ai.prompt.inBarHint', { max: fa(MAX_BAR), name: aiName() }), end: () => [prefSwitch(inBar, () => p.inBar, () => { p.inBar = !p.inBar; })] })),
      ...(withSkill ? skillParts(p, () => example(-1), example, () => { void addFiles(); }, again) : []),
      actions(saved ? prefLink(tr('common.delete'), remove, { danger: true }) : null, prefLink(tr('ai.skill.exportBtn'), exportFile), el('span', { class: 'space' }),
        prefButton(tr('common.cancel'), toList), prefButton(tr('common.save'), save, 'primary')),
    ],
  };
}

function exampleForm(shell: SettingsShell, p: Prompt, saved: boolean, i: number): SettingsView {
  const now = p.examples[i] ?? { title: '', input: '', output: '' };
  const title = prefField(tr('ai.example.titleLabel'), { value: now.title, placeholder: tr('ai.example.titlePh'), maxLength: NAME_LENGTH });
  const area = (label: string, value: string, placeholder: string): HTMLTextAreaElement => el('textarea', { class: 'fd-ta', dir: 'auto', placeholder, 'aria-label': label, spellcheck: 'false' }, value);
  const input = area(tr('ai.example.input'), now.input, tr('ai.example.inputPh', { name: aiName() }));
  const output = area(tr('ai.example.output'), now.output, tr('ai.example.outputPh'));
  const back = (): void => shell.show(promptForm(shell, p, saved, true));
  const save = (): void => {
    const next = { title: title.input.value.trim(), input: input.value.trim(), output: output.value.trim() };
    if (!next.input || !next.output) { assistantHost().toast(tr('ai.example.errBoth'), 'warn'); return; }
    p.examples.splice(i < 0 ? p.examples.length : i, 1, next);
    back();
  };
  return {
    title: i < 0 ? tr('ai.example.new') : tr('ai.example.num', { n: fa(i + 1) }),
    back: { label: tr('settings.backTo', { name: p.name || tr('ai.prompt') }), run: back },
    body: [
      prefCard(drawSetting({ label: tr('ai.example.title'), end: () => [title.box] })),
      prefTitle(tr('ai.example.input')), el('div', { class: 'pref-card pref-writing' }, input),
      prefTitle(tr('ai.example.output')), el('div', { class: 'pref-card pref-writing' }, output),
      actions(el('span', { class: 'space' }), prefButton(tr('common.cancel'), back), prefButton(tr('ai.example.save'), save, 'primary')),
    ],
  };
}

/** everything that is sent with the instruction is shown in full, so nothing hidden comes in with it */
function importView(shell: SettingsShell, p: Prompt): SettingsView {
  const host = assistantHost();
  const toList = (): void => shell.go('ai.prompts');
  const output = OUTPUTS.find(([value]) => value === p.output) ?? OUTPUTS[0];
  const facts = [tr('ai.import.outputChip', { output: tr(output[1]) }), p.examples.length ? tr('ai.import.examplesChip', { count: fa(p.examples.length) }) : '', p.files.length ? tr('ai.import.filesChip', { count: fa(p.files.length) }) : '', p.inBar ? tr('ai.import.inBarChip') : ''].filter(Boolean);
  const source = (text: string): HTMLElement => el('pre', { class: 'fd-src', dir: 'auto' }, text);
  const add = (): void => {
    if (!p.text) { host.toast(tr('ai.import.errNoInstr'), 'warn'); return; }
    if (p.inBar && barPrompts().length >= MAX_BAR) p.inBar = false;
    savePrompts([...prompts(), p]);
    host.toast(tr('ai.import.added', { name: p.name }), 'ok');
    toList();
  };
  return {
    title: tr('ai.prompts.importSkill'),
    back: { label: tr('settings.backTo', { name: tr('ai.prompts.myList') }), run: toList },
    body: [
      el('div', { class: 'pref-card pref-import' },
        el('div', { class: 'pref-prompt' }, el('span', { class: 'picture', html: S(promptIcon(p.icon)) }), el('span', { class: 'pref-tx' }, el('b', {}, p.name), p.desc ? el('small', {}, el('bdi', {}, p.desc)) : null)),
        el('div', { class: 'pref-chips' }, facts.map((fact) => el('span', { class: 'pref-tag' }, fact))),
        source(p.text.replace(/\{\{(\w+)\}\}/g, (_m, token: string) => `«${tokenLabel(token)}»`)),
        p.examples.map((x, i) => source(tr('ai.import.exampleBlock', { n: fa(i + 1), title: x.title ? `: ${x.title}` : '', input: x.input, output: x.output }))),
        p.files.map((f) => source(tr('ai.import.fileBlock', { name: f.name, text: f.text })))),
      prefNote(ICON.warn, tr('ai.import.warn')),
      ...(p.files.some((f) => f.text.length > MAX_FILE) ? [prefNote(ICON.info, tr('ai.import.bigFileNote'))] : []),
      actions(el('span', { class: 'space' }), prefButton(tr('common.cancel'), toList), prefButton(tr('ai.import.addBtn'), add, 'primary')),
    ],
  };
}

export const promptsPage = (shell: SettingsShell): SettingsSubPage => ({ id: 'ai.prompts', parent: 'ai', view: () => listView(shell) });
