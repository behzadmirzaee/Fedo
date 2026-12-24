// The settings: every page of the window, in the order of its list.
import { characterPage } from './fedora-character-settings.js';
import { promptsPage } from './fedora-prompt-settings.js';
import { servicePage } from './fedora-service-settings.js';
import { aiPage } from './fedora-settings.js';
import { aboutPage } from './settings-about.js';
import type { BarId } from './bar-catalog.js';
import { barPages } from './settings-bars.js';
import { filesPage, keysPage, writePage } from './settings-basics.js';
import { extPage } from './settings-ext.js';
import { fontPage } from './settings-font.js';
import type { SettingsHost } from './settings-host.js';
import { logoPage, lookPage } from './settings-look.js';
import { createSettingsWindow } from './settings-window.js';

export type SettingsPageId = 'look' | 'logo' | `bars.${BarId}` | 'font' | 'write' | 'files' | 'ai' | 'ai.service' | 'ai.character' | 'ai.prompts' | 'ext' | 'keys' | 'about';

export const createSettings = (host: SettingsHost): ReturnType<typeof createSettingsWindow> => createSettingsWindow({
  pages: (shell) => ({
    pages: [lookPage(host, shell), fontPage(host, shell.go), writePage(host), filesPage(host), aiPage(shell), extPage(host), keysPage(), aboutPage(host, shell.go)],
    subPages: [logoPage(host, shell), ...barPages(shell), servicePage(shell), characterPage(shell), promptsPage(shell)],
  }),
  watch: host.onUpdate,
});
