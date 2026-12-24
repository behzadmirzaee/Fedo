// Settings › AI › Character: who the assistant looks like, its name, and a character of the person's own.
import { AI_ICONS, CHARS, S, aiName, assistantHost, charOf, imgHTML, paintBrand, pickChar } from './fedora.js';
import type { AiSettings } from './fedora-types.js';
import { t as tr } from './i18n.js';
import { drawSetting, prefButton, prefCard, prefField, prefLink, prefNote, prefSwitch, prefTitle, redrawInPlace } from './settings-kit.js';
import type { SettingSpec } from './settings-kit.js';
import type { SettingsShell, SettingsSubPage } from './settings-window.js';
import { ICON, el } from './ui.js';

const MAX_IMAGE = 10 * 1024 * 1024;
const FACE_SIZE = 256;
const FULL_SIZE = 384;
const IMAGE_QUALITY = 0.88;
const NAME_LENGTH = 24;

const plainIcon = (index: number): string => S((AI_ICONS[index] ?? AI_ICONS[0])[1]);

/** the picture as a small WebP; rejects with a message for the person */
async function shrink(file: File, size: number): Promise<string> {
  if (file.size > MAX_IMAGE) throw new Error(tr('settings.ai.char.imgTooBig'));
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    // an SVG without a size of its own has none
    const width = image.naturalWidth || size;
    const height = image.naturalHeight || size;
    const scale = Math.min(1, size / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/webp', IMAGE_QUALITY);
  } catch {
    throw new Error(tr('settings.ai.char.imgBad'));
  } finally {
    URL.revokeObjectURL(url);
  }
}

const ownFaceOf = (s: AiSettings): string | null => s.aiCharFace || s.aiIconCustom;
const isOwn = (s: AiSettings): boolean => s.aiChar === 'own' || charOf(s).id === 'own';

function characterTiles(redraw: () => void): HTMLElement {
  const s = assistantHost().settings();
  const now = isOwn(s) ? 'own' : charOf(s).id;
  const tile = (id: string, name: string, picture: string): HTMLElement => {
    const on = id === now;
    return el('button', { class: 'pref-character' + (on ? ' on' : ''), role: 'radio', 'aria-checked': String(on), onclick: () => { pickChar(id); redraw(); } }, el('span', { class: 'picture', html: picture }), el('span', {}, name));
  };
  const face = ownFaceOf(s);
  return el('div', { class: 'pref-card pref-characters', role: 'radiogroup', 'aria-label': tr('settings.ai.char.label') },
    CHARS.map((c) => tile(c.id, c.name ?? '', imgHTML(c.full ?? c.face ?? '', ''))),
    tile('plain', tr('settings.ai.char.none'), plainIcon(s.aiIcon)),
    tile('own', tr('settings.ai.char.own'), face ? imgHTML(s.aiCharFull || face, '') : ICON.plus));
}
/** the person's own character: a face (needed) and a full figure (optional) */
function ownPictures(redraw: () => void): HTMLElement {
  const host = assistantHost();
  const s = host.settings();
  const apply = (patch: Partial<AiSettings>): void => { host.updateSettings(patch); paintBrand(); redraw(); };
  const slot = (key: 'aiCharFace' | 'aiCharFull', title: string, hint: string, size: number): HTMLElement => {
    const now = key === 'aiCharFace' ? ownFaceOf(s) : s.aiCharFull;
    const file = el('input', { type: 'file', accept: 'image/png,image/webp,image/svg+xml,image/jpeg', hidden: true });
    file.addEventListener('change', () => {
      const chosen = file.files?.[0];
      if (chosen) shrink(chosen, size).then((picture) => apply({ [key]: picture, aiChar: 'own', ...(key === 'aiCharFace' ? { aiIconCustom: null } : {}) }), (e: Error) => host.toast(e.message, 'warn'));
    });
    return el('div', { class: 'pref-row tall' },
      el('span', { class: 'pref-slot', html: now ? imgHTML(now, '') : ICON.image }),
      el('span', { class: 'pref-tx' }, el('span', { class: 'pref-name' }, title), el('small', {}, hint)),
      el('span', { class: 'pref-end' }, now && key === 'aiCharFull' ? prefLink(tr('common.delete'), () => apply({ [key]: null }), { danger: true }) : null,
        prefButton(tr(now ? 'settings.ai.char.replace' : 'settings.ai.char.chooseFile'), () => file.click()), file));
  };
  return prefCard(slot('aiCharFace', tr('settings.ai.char.face'), tr('settings.ai.char.faceHint'), FACE_SIZE), slot('aiCharFull', tr('settings.ai.char.full'), tr('settings.ai.char.fullHint'), FULL_SIZE));
}
function iconGrid(redraw: () => void): HTMLElement {
  const host = assistantHost();
  const now = host.settings().aiIcon;
  return el('div', { class: 'pref-card pref-icons', role: 'radiogroup', 'aria-label': tr('settings.ai.char.iconLabel') }, AI_ICONS.map(([name, path], i) =>
    el('button', { class: 'pref-icon' + (i === now ? ' on' : ''), role: 'radio', 'aria-checked': String(i === now), 'aria-label': tr(name), title: tr(name), html: S(path), onclick: () => { host.updateSettings({ aiIcon: i, aiChar: 'plain' }); paintBrand(); redraw(); } })));
}
function nameField(): HTMLElement {
  const host = assistantHost();
  const own = isOwn(host.settings());
  const { box, input } = prefField(tr('settings.ai.char.nameLabel'), { value: host.settings().aiName || (own ? '' : aiName()), placeholder: tr(own ? 'settings.ai.char.nameOwnPh' : 'settings.ai.char.namePh'), maxLength: NAME_LENGTH });
  input.addEventListener('input', () => {
    const name = input.value.trim();
    host.updateSettings({ aiName: name, ...(own ? { aiCharName: name } : {}) });
    paintBrand();
  });
  return box;
}
const showName = (): SettingSpec => {
  const host = assistantHost();
  const on = (): boolean => host.settings().aiShowName !== false;
  const label = tr('settings.ai.char.showName');
  return { label, hint: tr('settings.ai.char.showNameHint'), end: () => [prefSwitch(label, on, () => { host.updateSettings({ aiShowName: !on() }); paintBrand(); })] };
};
function characterBody(root: HTMLElement): void {
  const redraw = (): void => characterBody(root);
  const s = assistantHost().settings();
  const own = isOwn(s);
  redrawInPlace(root, [prefTitle(tr('settings.ai.char.label')), characterTiles(redraw),
    ...(own ? [ownPictures(redraw), prefNote(ICON.info, tr('settings.ai.char.ownNote'))] : []),
    ...(!own && charOf(s).id === 'plain' ? [prefTitle(tr('settings.ai.char.icon')), iconGrid(redraw)] : []),
    prefCard(drawSetting({ label: tr('settings.ai.char.nameLabel'), hint: tr('settings.ai.char.nameHint'), end: () => [nameField()] }), drawSetting(showName()))]);
}
export const characterPage = (shell: SettingsShell): SettingsSubPage => ({
  id: 'ai.character', parent: 'ai',
  view: () => {
    const root = el('div', {});
    characterBody(root);
    return { title: tr('settings.ai.tab.char'), back: { label: tr('settings.backTo', { name: tr('settings.sec.ai') }), run: () => shell.go('ai') }, body: [root] };
  },
});
