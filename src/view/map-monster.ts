// Fit the painted silhouette, ignoring the transparent margins in the original map tile.
function silhouette({ data, width, height }: ImageData) {
  let left = width,
    top = height,
    right = -1,
    bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!data[(y * width + x) * 4 + 3]) continue;
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    }
  }
  if (right < left) return null;
  return { left, top, width: right - left + 1, height: bottom - top + 1 };
}

export function drawMapMonster(
  context: CanvasRenderingContext2D,
  source: HTMLImageElement,
  outline?: string,
) {
  const size = context.canvas.width;
  context.drawImage(source, 0, 0);
  const bounds = silhouette(context.getImageData(0, 0, size, size));
  if (!bounds) return;
  context.clearRect(0, 0, size, size);
  context.imageSmoothingEnabled = false;

  // Reserve one pixel for the outline and two below it for the ground shadow.
  const footLine = size - 3;
  const scale = Math.min((size - 2) / bounds.width, (footLine - 1) / bounds.height);
  const width = Math.round(bounds.width * scale);
  const height = Math.round(bounds.height * scale);
  const x = Math.floor((size - width) / 2);
  const y = footLine - height;
  const stamp = (dx: number, dy: number) =>
    context.drawImage(
      source,
      bounds.left,
      bounds.top,
      bounds.width,
      bounds.height,
      x + dx,
      y + dy,
      width,
      height,
    );
  if (outline) {
    stamp(-1, 0);
    stamp(1, 0);
    stamp(0, -1);
    stamp(0, 1);
    context.globalCompositeOperation = 'source-in';
    context.fillStyle = outline;
    context.fillRect(0, 0, size, size);
    context.globalCompositeOperation = 'source-over';
  }
  stamp(0, 0);
}
