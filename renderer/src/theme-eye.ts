// Reads CSS colours as they end up on screen once painted over each other.
export interface Eye {
  see(layers: string[]): string;
  close(): void;
}
/** `place` is where the colours are looked up, so its own CSS variables count */
export function createEye(place: HTMLElement = document.body): Eye {
  const probe = document.createElement('span');
  probe.hidden = true;
  place.append(probe);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  return {
    see(layers) {
      if (!pen) return '#ffffff';
      for (const layer of layers) {
        probe.style.backgroundColor = layer;
        pen.fillStyle = getComputedStyle(probe).backgroundColor;
        pen.fillRect(0, 0, 1, 1);
      }
      return '#' + [...pen.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((v) => v.toString(16).padStart(2, '0')).join('');
    },
    close: () => { probe.remove(); },
  };
}
