// The editor works with `\n` and no BOM; a file keeps the line endings and the BOM it had.
const BOM = '\uFEFF';

/** `text` with the line endings most lines of `file` have, and its BOM */
export function inFormOf(file: string, text: string): string {
  const windows = file.split('\r\n').length - 1;
  const others = file.split('\n').length - 1 - windows;
  const plain = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  return (file.startsWith(BOM) ? BOM : '') + (windows > others ? plain.replace(/\n/g, '\r\n') : plain);
}
