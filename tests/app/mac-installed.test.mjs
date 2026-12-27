// Fedo as it is installed on a Mac, started by the Mac itself and not by playwright: Finder opens the files and the name
// is seen from outside. It uses the place where Fedo keeps its own things, so it runs only with FEDO_APP, on GitHub's Macs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { SETTLED, until, wait } from '../helpers/app.mjs';
import { appleScript, ofSystem, run, shoot } from '../helpers/mac.mjs';

const only = { skip: !(process.platform === 'darwin' && process.env.FEDO_APP && process.env.CI) && 'only for an installed Fedo on a Mac of GitHub' };
const PROFILE = join(homedir(), 'Library', 'Application Support', 'Fedo');
const BUNDLE = 'app.neveshtar.editor';

const quietly = (ask) => { try { return ask(); } catch { return ''; } };
const isOpen = () => quietly(() => ofSystem('exists process "Fedo"')) === 'true';
const title = () => quietly(() => ofSystem('get name of window 1 of process "Fedo"'));
const openInFinder = (path) => appleScript(`tell application "Finder" to open (POSIX file "${path}" as alias) using (application file id "${BUNDLE}")`);
async function quit() {
  appleScript('tell application "Fedo" to quit');
  assert.equal(await until(isOpen, (open) => !open, 15000), false);
}

test('Finder opens files in the installed Fedo, and its tabs come back', only, async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'fedo-finder-')));
  const [first, second] = ['first.md', 'دوم.md'].map((name) => join(dir, name));
  writeFileSync(first, '# First\n');
  writeFileSync(second, '# دوم\n');
  mkdirSync(PROFILE, { recursive: true });
  writeFileSync(join(PROFILE, 'settings.json'), JSON.stringify(SETTLED));
  const opened = () => JSON.parse(readFileSync(join(PROFILE, 'session.json'), 'utf8')).windows.flatMap((win) => win.tabs.map((tab) => tab.path));
  try {
    openInFinder(first);
    assert.match(await until(title, (name) => name.includes('first'), 30000), /first/);
    shoot('installed');
    assert.equal(ofSystem('get name of menu bar item 2 of menu bar 1 of process "Fedo"'), 'Fedo');
    openInFinder(second);
    assert.match(await until(title, (name) => name.includes('دوم')), /دوم/);
    await wait(1500);
    await quit();
    assert.deepEqual(opened(), [first, second]);
    run('open', ['-b', BUNDLE]);
    assert.match(await until(title, (name) => name.includes('دوم'), 30000), /دوم/);
    await quit();
  } finally {
    quietly(() => run('pkill', ['-x', 'Fedo']));
    rmSync(dir, { recursive: true, force: true });
  }
});

test('macOS offers Fedo for .md files', only, () => {
  const file = join(mkdtempSync(join(tmpdir(), 'fedo-kind-')), 'a.md');
  writeFileSync(file, 'text\n');
  const apps = run('osascript', ['-l', 'JavaScript', '-e', `ObjC.import('AppKit');
    ObjC.deepUnwrap($.NSWorkspace.sharedWorkspace.URLsForApplicationsToOpenURL($.NSURL.fileURLWithPath('${file}')).valueForKey('path')).join('\\n')`]);
  assert.match(apps, /\/Fedo\.app/);
});
