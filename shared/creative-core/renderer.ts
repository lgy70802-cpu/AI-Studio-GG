import type { Canvas, Layer, Scene } from './schema.js';
export interface RenderContext {
  now: () => Date;
  timeZone: string;
  assetUrl: (assetId: string) => string | undefined;
  capabilities: ReadonlySet<string>;
  deviceProfile?: { id: string; width: number; height: number };
}
export function background(canvas: Canvas): string {
  const bg = canvas.background;
  if (bg.type === 'solid') return bg.color;
  if (bg.type === 'gradient')
    return `linear-gradient(${bg.angle}deg,${bg.from},${bg.to})`;
  return 'transparent';
}
export function buildScene(
  scene: Scene,
  layoutId: string,
  context: RenderContext,
) {
  const layout = scene.layouts.find((item) => item.id === layoutId);
  if (!layout) throw Error('布局不存在。');
  const time = context.now();
  return {
    canvas: layout.canvas ?? scene.canvas,
    deviceProfile: context.deviceProfile,
    layers: layout.layers
      .filter((layer) => layer.visible)
      .map((layer) => {
        const url = layer.assetId ? context.assetUrl(layer.assetId) : undefined;
        const diagnostic =
          media(layer) && !url
            ? '素材未解析'
            : layer.capability && !context.capabilities.has(layer.capability)
              ? '缺少渲染能力'
              : null;
        let text = layer.text;
        if (layer.type === 'clock')
          text = new Intl.DateTimeFormat('en-GB', {
            timeZone: context.timeZone,
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }).format(time);
        if (layer.type === 'date')
          text = new Intl.DateTimeFormat('en-GB', {
            timeZone: context.timeZone,
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
          }).format(time);
        return { layer, url, diagnostic, text };
      }),
  };
}
function media(layer: Layer) {
  return layer.type === 'image' || layer.type === 'video';
}
