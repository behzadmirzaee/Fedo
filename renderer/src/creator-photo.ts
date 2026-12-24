// The creator's photo: the one on GitHub now. Until it arrives, and without internet, the last one that was fetched;
// before the first fetch, the one bundled with the app.
import BUNDLED from './creator/behzad.webp?url';

const FRESH_MS = 60 * 60 * 1000;

let shown = BUNDLED;
let askedAt = 0;

/** shows `bytes` where the photo is, once they turn out to be a picture that opens */
async function change(image: HTMLImageElement, bytes: Uint8Array<ArrayBuffer> | null): Promise<void> {
  if (!bytes?.length) return;
  const url = URL.createObjectURL(new Blob([bytes]));
  const trial = new Image();
  trial.src = url;
  try { await trial.decode(); } catch { URL.revokeObjectURL(url); return; }
  if (shown !== BUNDLED) URL.revokeObjectURL(shown);
  shown = url;
  image.src = url;
}

export function keepCreatorPhoto(image: HTMLImageElement): void {
  image.src = shown;
  if (Date.now() - askedAt < FRESH_MS) return;
  askedAt = Date.now();
  void window.api.creatorPhotoSaved()
    .then((bytes) => change(image, bytes))
    .then(() => window.api.creatorPhotoLatest())
    .then((bytes) => {
      if (!bytes) askedAt = 0;
      return change(image, bytes);
    });
}
