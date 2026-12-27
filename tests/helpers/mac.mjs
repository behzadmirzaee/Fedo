// The Mac itself, as a person uses it: its real keys, its windows and Finder.
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { wait } from './app.mjs';

const SHOTS = process.env.FEDO_SHOTS;

export const run = (program, args, options = {}) => execFileSync(program, args, { encoding: 'utf8', timeout: 60000, ...options }).trim();
export const appleScript = (...lines) => run('osascript', lines.flatMap((line) => ['-e', line]));
/** asks System Events, which sees the windows and menus of every app */
export const ofSystem = (question) => appleScript(`tell application "System Events" to ${question}`);

/** the whole screen as a person sees it, for looking at after the run */
export function shoot(name) {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  run('screencapture', ['-x', join(SHOTS, `${name}.png`)]);
}

const holding = (held) => (held.length ? ` using {${held.map((name) => `${name} down`).join(', ')}}` : '');
/** the places of keys on the keyboard: what they write depends on the keyboard language */
const PLACES = { a: 0, s: 1, h: 4, g: 5, z: 6, c: 8, v: 9, 2: 19, l: 37, space: 49 };

/** a key pressed on the Mac itself: the ones of playwright go to the page and never reach the menu bar */
export async function press(fedo, key, ...held) {
  await fedo.app.evaluate(({ app }) => { app.focus({ steal: true }); });
  await wait(300);
  ofSystem(`keystroke "${key}"${holding(held)}`);
  await wait(500);
}

export async function pressPlace(place, ...held) {
  ofSystem(`key code ${PLACES[place]}${holding(held)}`);
  await wait(120);
}

const SELECT_KEYBOARD = `
import Carbon
let wanted = CommandLine.arguments[1]
let all = TISCreateInputSourceList(nil, true).takeRetainedValue() as! [TISInputSource]
let id = { (source: TISInputSource) in Unmanaged<CFString>.fromOpaque(TISGetInputSourceProperty(source, kTISPropertyInputSourceID)).takeUnretainedValue() as String }
guard let source = all.first(where: { id($0) == wanted }) else { print("none of", all.map(id).filter { $0.contains("Persian") }); exit(1) }
TISEnableInputSource(source)
exit(TISSelectInputSource(source) == noErr ? 0 : 2)
`;
/** the keyboard language, as chosen from the menu bar of the Mac */
export function selectKeyboard(id) { run('swift', ['-', id], { input: SELECT_KEYBOARD }); }
