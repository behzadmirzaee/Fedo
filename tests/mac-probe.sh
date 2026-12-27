#!/bin/bash
# TEMPORARY: what macOS does with the downloaded app, and with its keys after an update. Removed before merging.
shots=$FEDO_SHOTS; mkdir -p "$shots"
limit() { perl -e 'alarm shift; exec @ARGV or die' "$@"; }
say() { echo "== $(date +%T) $*"; }
sys() { limit 20 osascript -e "tell application \"System Events\" to $1" 2>&1; }
windows() { for p in CoreServicesUIAgent SecurityAgent UserNotificationCenter Fedo; do echo "[$p] $(sys "get {name, value of static texts, name of buttons} of windows of process \"$p\"")"; done; }
running() { pgrep -lf 'Applications/Fedo.app/Contents/MacOS/Fedo' || echo "Fedo is not running"; }
say gatekeeper; spctl --status; sudo -n spctl --global-enable 2>&1; spctl --status; sw_vers
say "download mark on the dmg"
dmg=$(ls release/*.dmg | head -1); cp "$dmg" /tmp/Downloaded.dmg
xattr -w com.apple.quarantine "0083;$(printf %x "$(date +%s)");Safari;$(uuidgen)" /tmp/Downloaded.dmg
rm -rf /Applications/Fedo.app
limit 30 open /tmp/Downloaded.dmg; sleep 10; screencapture -x "$shots/dmg.png"; windows
vol=$(ls -d /Volumes/Fedo* | head -1); echo "volume: $vol"
limit 60 osascript -e "tell application \"Finder\" to duplicate (POSIX file \"$vol/Fedo.app\" as alias) to (POSIX file \"/Applications\" as alias) with replacing" 2>&1
[ -d /Applications/Fedo.app ] || { echo "copied by ditto"; ditto "$vol/Fedo.app" /Applications/Fedo.app; }
xattr -p com.apple.quarantine /Applications/Fedo.app || xattr -w com.apple.quarantine "0083;$(printf %x "$(date +%s)");Safari;$(uuidgen)" /Applications/Fedo.app
say assessment; limit 60 spctl --assess --type execute -vv /Applications/Fedo.app 2>&1
say "first opening"; limit 30 open /Applications/Fedo.app 2>&1; sleep 12; screencapture -x "$shots/first-open.png"; windows; running
sys 'key code 53'; sleep 2
say "settings page"; limit 20 open "x-apple.systempreferences:com.apple.settings.PrivacySecurity.extension?Security"; sleep 8; screencapture -x "$shots/privacy.png"
limit 60 osascript -e 'tell application "System Events" to tell process "System Settings" to get entire contents of window 1' 2>&1 | tr ',' '\n' | grep -iE "fedo|anyway|error" | head
pkill -x "System Settings"; hdiutil detach "$vol" -force 2>&1 | tail -1
say "without the mark"; xattr -dr com.apple.quarantine /Applications/Fedo.app; limit 30 open /Applications/Fedo.app; sleep 10; running; screencapture -x "$shots/first-run.png"; windows; pkill -x Fedo; sleep 2
say "keys after an update"
cat > /tmp/keys.mjs <<JS
const { Fedo, wait } = await import('$PWD/tests/helpers/app.mjs');
const { execFileSync } = await import('node:child_process');
const [,, step, dir] = process.argv;
const fedo = await Fedo.start({ folder: dir, ...(step === 'read' ? { profile: dir + '/profile' } : { files: { 'a.md': 'x' } }) });
const ask = step === 'read' ? () => window.api.aiKeyInfo('gemini') : () => window.api.aiKeySet('gemini', 'made-up-key');
console.log(step, JSON.stringify(await Promise.race([fedo.page.evaluate(ask), wait(15000).then(() => 'no answer in 15 s')])));
execFileSync('screencapture', ['-x', '$shots/keychain-' + Date.now() + '.png']);
await Promise.race([fedo.quit({ keep: true }), wait(10000)]);
process.exit(0);
JS
mkdir -p /tmp/keydir; export FEDO_APP=/Applications/Fedo.app/Contents/MacOS/Fedo
limit 60 node /tmp/keys.mjs write /tmp/keydir; limit 60 node /tmp/keys.mjs read /tmp/keydir
say "a changed app, signed again"; echo changed > /Applications/Fedo.app/Contents/Resources/changed.txt
codesign --force --deep --sign - /Applications/Fedo.app 2>&1
limit 60 node /tmp/keys.mjs read /tmp/keydir & sleep 18; windows; wait
pkill -x Fedo; say end
exit 0
