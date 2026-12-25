// Addresses people type by hand: `example.com` is a website, `info@example.com` an email, `note.md` a file.

/** endings of files that are also written like a site's: `readme.md`, `main.rs` */
const FILES = new Set(('md markdown mdown mkd txt log pdf doc docx odt rtf xls xlsx ods csv tsv ppt pptx odp epub json xml yaml yml toml html htm css js mjs ts tsx jsx py rs sh pl rb go java c h cpp cs php sql ini '
  + 'png jpg jpeg gif webp svg bmp ico tif tiff avif heic psd ai fig mp3 wav ogg opus m4a aac flac mp4 m4v webm mkv mov avi wmv mpg mpeg zip rar 7z tar gz exe bat cmd msi lnk').split(' '));
const SITE = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+([a-z]{2,})(?::\d+)?(?:[/?#]\S*)?$/i;
const EMAIL = /^[^\s@/:?#]+@(?:[a-z0-9-]+\.)+[a-z]{2,}$/i;

/** the whole address of a site or an email written without its beginning; null when it is neither */
export function webAddressOf(written: string): string | null {
  if (EMAIL.test(written)) return `mailto:${written}`;
  const ending = SITE.exec(written)?.[1];
  if (!ending) return null;
  // `site.ir/page.html` is on a site; `page.html` alone is a file
  return FILES.has(ending.toLowerCase()) && !/^www\./i.test(written) ? null : `https://${written}`;
}

/** what was typed in the link window, ready for the document; '' when there is no address in it */
export function linkAddress(typed: string): string {
  // the field starts with `https://`, and people paste a whole address after it
  const address = typed.trim().replace(/^https?:\/\/(?=https?:\/\/|mailto:|#)/i, '');
  if (/^(?:https?:\/*|mailto:)$/i.test(address)) return '';
  return webAddressOf(address) ?? address;
}
