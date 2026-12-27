#!/bin/bash
# TEMPORARY: does the panel for opening files come in Apple's own TextEdit? Removed before merging.
ask() { perl -e 'alarm shift; exec @ARGV or die' 15 osascript -e "tell application \"System Events\" to $1" 2>&1; }
printf 'text\n' > /tmp/a.txt; open -a TextEdit /tmp/a.txt; sleep 8
echo "$(date +%T) before: $(ask 'get {name, subrole} of windows of process "TextEdit"')"
osascript -e 'tell application "TextEdit" to activate'; sleep 1; ask 'keystroke "o" using command down'
for i in 1 2 3 4 5 6 7 8 9 10 11 12; do sleep 6; echo "$(date +%T) $(ask 'get {name, subrole} of windows of process "TextEdit"')"; done
exit 0
