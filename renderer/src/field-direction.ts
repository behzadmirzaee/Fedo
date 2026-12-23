// Text fields follow the document's rule: any Persian letter turns the field right-to-left, whatever the text
// starts with. An empty field goes back to the side of its placeholder. Fields made for English stay as they are.
import { dirOfText } from './text-direction.js';

const FIELDS = 'input[type="text"], input[type="search"], input:not([type])';
const ENGLISH_ONLY = '[data-dir="ltr"], .ltr';
const OWN_DIR = 'ownDir';

/** Turns one field to the side of what is written in it. */
export function turnField(field: HTMLInputElement): void {
  if (field.matches(ENGLISH_ONLY)) return;
  // the side it was made with, so an emptied field gets it back
  if (!(OWN_DIR in field.dataset)) {
    if (field.getAttribute('dir') === 'ltr') return;
    field.dataset[OWN_DIR] = field.getAttribute('dir') ?? '';
  }
  const own = field.dataset[OWN_DIR] ?? '';
  const dir = dirOfText(field.value) ?? own;
  if (dir) field.setAttribute('dir', dir);
  else field.removeAttribute('dir');
}

/** Every text field of the app, also the ones that are not on the page yet. */
export function installFieldDirection(): void {
  for (const type of ['input', 'focusin']) {
    document.addEventListener(type, ({ target }) => {
      if (target instanceof HTMLInputElement && target.matches(FIELDS)) turnField(target);
    }, true);
  }
}
