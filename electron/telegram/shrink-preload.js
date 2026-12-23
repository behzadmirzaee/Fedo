// Runs in the hidden window of shrink.js: draws one picture smaller and hands it back as WebP.
const { ipcRenderer } = require('electron');

ipcRenderer.on('shrink', async (_e, /** @type {{ bytes: Uint8Array<ArrayBuffer>, type: string, side: number, quality: number, onlyAbove: boolean }} */ job) => {
  try {
    const picture = await createImageBitmap(new Blob([job.bytes], { type: job.type }));
    const scale = Math.min(1, job.side / Math.max(picture.width, picture.height));
    if (job.onlyAbove && scale === 1) { ipcRenderer.send('shrunk', null); return; }
    const canvas = new OffscreenCanvas(Math.max(1, Math.round(picture.width * scale)), Math.max(1, Math.round(picture.height * scale)));
    const pen = canvas.getContext('2d');
    if (!pen) throw new Error('canvas');
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
    picture.close();
    const small = await canvas.convertToBlob({ type: 'image/webp', quality: job.quality });
    ipcRenderer.send('shrunk', new Uint8Array(await small.arrayBuffer()));
  } catch {
    ipcRenderer.send('shrunk', null);
  }
});
ipcRenderer.send('shrink-ready');
