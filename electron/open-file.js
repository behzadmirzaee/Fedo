// Opening a file with the system's own program. The path may come from a link in a document someone else wrote,
// so what could run, or lead to another computer, is only opened after the person says so.
const path = require('path');
const fsp = require('fs').promises;

/** documents, pictures, sound and video: opening one shows it, and runs nothing by itself */
const SAFE = new Set(('pdf doc docx odt rtf xls xlsx ods csv tsv ppt pptx odp epub txt log md markdown json xml yaml yml toml html htm '
  + 'png jpg jpeg jfif gif webp svg bmp ico tif tiff avif heic heif psd ai eps fig sketch '
  + 'mp3 wav ogg oga opus m4a aac flac wma mid mp4 m4v webm mkv mov avi wmv mpg mpeg srt vtt').split(' '));

/** the computer in `\\server\share` or `//server/share`; '' for a file here. Device paths (`\\?\…`) count as another computer */
const serverOf = (p) => /^[\\/]{2}([^\\/]*)/.exec(p)?.[1].toLowerCase() ?? '';
/** `report.pdf` yes; `tool.exe`, `tool.exe.`, `notes` and `a.txt:hidden.exe` no */
const isSafe = (p) => !path.win32.basename(p).includes(':') && SAFE.has(path.win32.extname(p).slice(1).toLowerCase());

/**
 * `sure`: the person has been asked. `from`: the document the link is in; its own server is no news. Gives 'opened', 'missing', 'ask' (it may be a program),
 * 'ask-network' (it is on another computer, which has not been contacted yet), or { error }.
 */
async function openFile(shell, address, { sure = false, from = '' } = {}) {
  const p = String(address || '');
  if (!p || p.includes('\0')) return 'missing';
  if (!sure && serverOf(p) !== serverOf(from)) return 'ask-network';
  const file = path.normalize(p);
  const stat = await fsp.stat(file).catch(() => null);
  if (!stat) return 'missing';
  if (!sure && !stat.isDirectory() && !isSafe(file)) return 'ask';
  const error = await shell.openPath(file);
  return error ? { error } : 'opened';
}

module.exports = { openFile, isSafe, serverOf };
