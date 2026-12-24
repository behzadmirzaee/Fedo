// What the settings pages need from the rest of the app.
import type { FEDO_DOC } from './default-settings.js';
import type { Settings, UpdateState } from './types.js';

export type DocLook = typeof FEDO_DOC;
/** fonts tried on in the preview before one is picked */
export type FontChoice = Partial<Pick<Settings, 'textFont' | 'textFontEn' | 'headFont' | 'headFontEn'>>;

export interface SettingsHost {
  settings: () => Settings;
  update: (patch: Partial<Settings>) => void;

  customThemes: () => readonly { id: string; name: string; css: string }[];
  /** asks for the theme files again; `changed` runs when they are not what they were */
  reloadThemes: (changed: () => void) => void;
  openThemeGallery: (changed: () => void) => void;
  changeLanguage: (lang: string) => Promise<void>;

  /** the CSS font stacks of the document, with some fonts tried on */
  docFonts: (choice: FontChoice) => { text: string; head: string };
  docDefaults: () => DocLook;
  setDocDefaults: (patch: Partial<DocLook>) => void;

  /** empties the «recent» list and offers it back; `changed` runs after each of the two */
  clearRecent: (changed: () => void) => void;

  updates: () => UpdateState;
  /** runs `paint` on every news about the update while `node` is on the page */
  onUpdate: (node: HTMLElement, paint: () => void) => void;
  installUpdate: () => void;
}
