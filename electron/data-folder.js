// Where Fedo keeps its own things.
const fs = require('fs');
const path = require('path');

/** The app used to be called Neveshtar: carry its settings, history and drafts over once. @param {Electron.App} app */
function useDataFolder(app) {
  app.setName('Fedo');
  try {
    const newDir = path.join(app.getPath('appData'), 'Fedo');
    const oldDir = path.join(app.getPath('appData'), 'Neveshtar');
    const explicit = process.argv.some((a) => a.startsWith('--user-data-dir'));
    if (explicit) return;
    app.setPath('userData', newDir);
    if (!fs.existsSync(oldDir) || fs.existsSync(path.join(newDir, 'settings.json'))) return;
    fs.mkdirSync(newDir, { recursive: true });
    for (const f of ['settings.json', 'session.json', 'history', 'drafts', 'themes', 'images']) {
      const src = path.join(oldDir, f);
      if (fs.existsSync(src)) fs.cpSync(src, path.join(newDir, f), { recursive: true });
    }
  } catch {}
}

/** @param {Electron.App} app */
function dataPaths(app) {
  /** @param {string} name */
  const at = (name) => () => path.join(app.getPath('userData'), name);
  return {
    history: at('history'), drafts: at('drafts'), marks: at('ai-marks'), images: at('images'), themes: at('themes'),
    settings: at('settings.json'), session: at('session.json'), closed: at('closed.json'), picker: at('picker.json'),
  };
}

module.exports = { dataPaths, useDataFolder };
