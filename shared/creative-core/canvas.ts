import type { Canvas, Layer } from './schema.js';

export function fitScale(canvas: Canvas, width: number, height: number) {
  return Math.min(width / canvas.width, height / canvas.height);
}
export function moveLayer(
  layer: Layer,
  dx: number,
  dy: number,
  grid = 1,
): Layer {
  if (layer.locked) return layer;
  const { x, y } = layer.transform;
  return {
    ...layer,
    transform: {
      ...layer.transform,
      x: Math.round((x + dx) / grid) * grid,
      y: Math.round((y + dy) / grid) * grid,
    },
  };
}
