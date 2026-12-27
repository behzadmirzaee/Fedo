#!/bin/bash
# TEMPORARY: which ways of starting the installed app macOS accepts. Removed before merging.
app=/Applications/Fedo.app; id=app.neveshtar.editor
say() { echo "== $(date +%T) $*"; }
limit() { perl -e 'alarm shift; exec @ARGV or die' "$@"; }
sys() { limit 15 osascript -e "tell application \"System Events\" to $1" 2>&1; }
state() { sleep 7; pgrep -lf 'Fedo.app/Contents/MacOS/Fedo' | head -1 || true; pgrep -f 'Fedo.app/Contents/MacOS/Fedo' >/dev/null && echo "RUNS" || echo "DOES NOT RUN"; sys 'get value of static texts of windows of process "CoreServicesUIAgent"'; }
stop() { pkill -f 'Fedo.app/Contents/MacOS/Fedo'; pkill -x CoreServicesUIAgent; sleep 2; }
why() { log show --last 25s --info --predicate 'eventMessage CONTAINS "LAUNCH" OR process == "syspolicyd" OR process == "amfid"' 2>/dev/null | grep -iE "fedo|neveshtar|LAUNCH" | cut -c1-420 | tail -12; }
known() { /System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -dump 2>/dev/null | grep -B2 -A40 -E "^path: .*Fedo\.app" | grep -E "^(path|identifier|flags|launch|bundle flags|reg date|container)" | head -20; }
printf '# First\n' > /tmp/first.md
dmg=$(ls dmg/*.dmg | head -1)
say "copied from the .dmg, mounted as the test does"
hdiutil attach -nobrowse -mountpoint /tmp/fedo-dmg "$dmg" >/dev/null; cp -R /tmp/fedo-dmg/Fedo.app /Applications/; hdiutil detach /tmp/fedo-dmg >/dev/null
xattr -lr $app | head -3; known
say "open by path"; limit 20 open $app; state; why; stop
say "open a file with it by path"; limit 20 open -a $app /tmp/first.md; state; why; stop
say "open by id"; limit 20 open -b $id /tmp/first.md; state; why; stop
say "Finder, by id"; limit 30 osascript -e "tell application \"Finder\" to open (POSIX file \"/tmp/first.md\" as alias) using (application file id \"$id\")" 2>&1; state; why; stop
say "Finder, by path"; limit 30 osascript -e "tell application \"Finder\" to open (POSIX file \"/tmp/first.md\" as alias) using (POSIX file \"$app\" as alias)" 2>&1; state; why; stop
say "Finder opens the app"; limit 30 osascript -e "tell application \"Finder\" to open (POSIX file \"$app\" as alias)" 2>&1; state; why; stop
say "started directly, then by path"; ($app/Contents/MacOS/Fedo --inspect=0 >/dev/null 2>&1 &); sleep 6; stop; limit 20 open $app; state; why; stop
say "known"; known
say end; exit 0
