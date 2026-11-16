/** A real PNG data URL of the given size, drawn here so it is known to decode. */
export function makePng(size: number, fill: string): string {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No 2d canvas context');
  context.fillStyle = fill;
  context.fillRect(0, 0, size, size);
  return canvas.toDataURL('image/png');
}
