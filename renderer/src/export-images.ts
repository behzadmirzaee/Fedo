// Images in an exported document: the caption under them and the size they have on screen.

/** how wide each image block of an open document is, in CSS pixels of the page; 0 when it hasn't loaded */
export function shownImageWidths(root: HTMLElement): number[] {
  return [...root.querySelectorAll<HTMLElement>('.milkdown-image-block')].map((block) => {
    const image = block.querySelector('img');
    return image?.complete ? image.offsetWidth : 0;
  });
}

/** Turns every image block into a figure with its caption. */
export function captionImages(doc: Document, widths: readonly number[]): void {
  const images = [...doc.querySelectorAll<HTMLImageElement>('img[data-type="image-block"]')];
  images.forEach((image, i) => {
    const caption = image.getAttribute('caption')?.trim();
    const figure = doc.createElement('figure');
    image.replaceWith(figure);
    figure.append(image);
    // the same number of blocks in both: otherwise a width could land on another image
    const width = widths.length === images.length ? widths[i] ?? 0 : 0;
    if (width) image.style.width = `${String(Math.round(width))}px`;
    if (caption) figure.append(Object.assign(doc.createElement('figcaption'), { textContent: caption }));
    for (const name of ['data-type', 'caption', 'ratio']) image.removeAttribute(name);
  });
}
