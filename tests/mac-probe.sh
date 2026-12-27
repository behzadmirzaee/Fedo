#!/bin/bash
# TEMPORARY: what macOS does with the downloaded app, and with its keys after an update. Removed before merging.
shots=$FEDO_SHOTS; mkdir -p "$shots"
sys() { osascript -e "tell application \"System Events\" to $1" 2>&1; }
windows() { for p in CoreServicesUIAgent SecurityAgent "System Settings" Fedo; do echo "[$p] $(sys "get {name, value of static texts, name of buttons} of windows of process \"$p\"")"; done; }
echo "== gatekeeper"; spctl --status; sudo spctl --master-enable 2>&1; sudo spctl --global-enable 2>&1; spctl --status
echo "== download mark on the dmg"
dmg=$(ls release/*.dmg | head -1); cp "$dmg" /tmp/Downloaded.dmg
xattr -w com.apple.quarantine "0083;$(printf %x "$(date +%s)");Safari;$(uuidgen)" /tmp/Downloaded.dmg
rm -rf /Applications/Fedo.app
open /tmp/Downloaded.dmg; sleep 12; screencapture -x "$shots/dmg.png"; windows; ls -la /Volumes
vol=$(ls -d /Volumes/Fedo* | head -1); echo "volume: $vol"
osascript -e "tell application \"Finder\" to duplicate (POSIX file \"$vol/Fedo.app\" as alias) to (POSIX file \"/Applications\" as alias) with replacing" 2>&1
xattr -l /Applications/Fedo.app | head -5
echo "== assessment"; spctl --assess --type execute -vv /Applications/Fedo.app 2>&1
echo "== first opening"; open /Applications/Fedo.app 2>&1; sleep 12; windows; screencapture -x "$shots/first-open.png"; pgrep -lf 'Applications/Fedo.app/Contents/MacOS/Fedo'
osascript -e 'tell application "System Events" to key code 36' 2>&1; sleep 2
echo "== settings page"; open "x-apple.systempreferences:com.apple.settings.PrivacySecurity.extension?Security"; sleep 10; screencapture -x "$shots/privacy.png"
osascript -e 'tell application "System Events" to tell process "System Settings" to get value of every static text of entire contents of window 1' 2>&1 | tr ',' '\n' | grep -iE "fedo|open anyway|blocked|allow" | head
osascript -e 'tell application "System Events" to tell process "System Settings" to get name of every button of entire contents of window 1' 2>&1 | tr ',' '\n' | grep -iE "anyway|allow" | head
sys 'get entire contents of window 1 of process "System Settings"' | tr ',' '\n' | grep -iE "fedo|anyway" | head
pkill -x "System Settings"; hdiutil detach "$vol" 2>&1 | tail -1
echo "== without the mark"; xattr -dr com.apple.quarantine /Applications/Fedo.app; open /Applications/Fedo.app; sleep 10; pgrep -lf 'Applications/Fedo.app/Contents/MacOS/Fedo'; screencapture -x "$shots/first-run.png"; windows; pkill -x Fedo
echo "== keys after an update"
cat > /tmp/keys.mjs <<JS
const { Fedo, wait } = await import('$PWD/tests/helpers/app.mjs');
const [,, step, dir] = process.argv;
const fedo = await Fedo.start({ folder: dir, ...(step === 'read' ? { profile: dir + '/profile' } : { files: { 'a.md': 'x' } }) });
const ask = step === 'read' ? () => window.api.aiKeyInfo('gemini') : () => window.api.aiKeySet('gemini', 'made-up-key');
const result = await Promise.race([fedo.page.evaluate(ask), wait(15000).then(() => 'no answer in 15 s')]);
console.log(step, JSON.stringify(result));
if (step === 'read') { const { execFileSync } = await import('node:child_process'); console.log(execFileSync('bash', ['-c', 'screencapture -x $shots/keychain.png; osascript -e "tell application \\\\"System Events\\\\" to get {name, value of static texts} of windows of process \\\\"SecurityAgent\\\\"" 2>&1 || true']).toString()); }
await fedo.quit({ keep: true });
JS
mkdir -p /tmp/keydir; export FEDO_APP=/Applications/Fedo.app/Contents/MacOS/Fedo
node /tmp/keys.mjs write /tmp/keydir; node /tmp/keys.mjs read /tmp/keydir
echo "now a changed app, signed again"; echo changed > /Applications/Fedo.app/Contents/Resources/changed.txt
codesign --force --deep --sign - /Applications/Fedo.app 2>&1; timeout 60 node /tmp/keys.mjs read /tmp/keydir
echo '== caret'; node tests/mac-lines-probe.mjs
exit 0
