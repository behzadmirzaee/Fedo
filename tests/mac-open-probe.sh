#!/bin/bash
# TEMPORARY: which ways of starting the installed app macOS accepts. Removed before merging.
app=/Applications/Fedo.app; id=app.neveshtar.editor
say() { echo "== $(date +%T) $*"; }
limit() { perl -e 'alarm shift; exec @ARGV or die' "$@"; }
sys() { limit 15 osascript -e "tell application \"System Events\" to $1" 2>&1; }
dialogs() { sys 'get value of static texts of windows of process "CoreServicesUIAgent"'; }
state() { sleep 7; pgrep -f "$1/Contents/MacOS" >/dev/null && echo "RUNS $1" || echo "DOES NOT RUN $1"; echo "dialogs: $(dialogs)"; }
stop() { pkill -f 'Fedo.app/Contents/MacOS/Fedo'; pkill -x TextEdit; pkill -x CoreServicesUIAgent; sleep 2; }
finder() { limit 30 osascript -e "tell application \"Finder\" to open (POSIX file \"$1\" as alias) using (application file id \"$2\")" 2>&1; }
install() { rm -rf $app; ditto /tmp/fedo-dmg/Fedo.app $app; }
mark() { xattr -w com.apple.quarantine "0083;$(printf %x "$(date +%s)");Safari;$(uuidgen)" $app; }
hdiutil attach -nobrowse -mountpoint /tmp/fedo-dmg "$(ls dmg/*.dmg | head -1)" >/dev/null
mkdir -p ~/Desktop/fedo-test; printf '# First\n' | tee /tmp/first.md > ~/Desktop/fedo-test/first.md
install
for file in /tmp/first.md ~/Desktop/fedo-test/first.md; do
  say "Finder opens $file with TextEdit"; finder "$file" com.apple.TextEdit; state TextEdit.app; stop
  say "Finder opens $file with Fedo"; finder "$file" $id; state Fedo.app; stop
done
say "the panel"; FEDO_APP=$app/Contents/MacOS/Fedo limit 150 node tests/mac-panel-probe.mjs; stop
say "marked as downloaded, the mark removed before the first opening"; install; mark; xattr -dr com.apple.quarantine $app; limit 20 open $app; state Fedo.app; stop
say "marked as downloaded, opened, refused"; install; mark; (limit 25 open $app 2>&1 &); for i in 1 2 3 4 5 6 7 8; do sleep 5; dialogs | grep -q "Not Opened" && break; done; dialogs
sys 'click button "Done" of window 1 of process "CoreServicesUIAgent"'; sleep 2; echo "after Done: $(dialogs)"
say "settings page"; limit 20 open "x-apple.systempreferences:com.apple.settings.PrivacySecurity.extension?Security"; sleep 8
cat > /tmp/read.applescript <<'AS'
tell application "System Events" to tell process "System Settings"
  set found to {}
  repeat with part in (entire contents of window 1)
    try
      set kind to role of part
      if kind is "AXStaticText" then set end of found to value of part
      if kind is "AXButton" then set end of found to "[" & (name of part) & "]"
    end try
  end repeat
  return found
end tell
AS
limit 100 osascript /tmp/read.applescript 2>&1 | cut -c1-3000; pkill -x "System Settings"
say "then the mark removed"; xattr -dr com.apple.quarantine $app; limit 20 open $app; state Fedo.app; stop
say end; exit 0
