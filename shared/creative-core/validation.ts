import { normalizeImageStyle } from './image.js';
import { layerTypes, type Canvas, type Kind, type Scene } from './schema.js';

export const identifier = (id: unknown): id is string =>
  typeof id === 'string' && /^[\w.-]{1,128}$/.test(id);
const color = (value: unknown) =>
  typeof value === 'string' && /^#[a-f0-9]{6}$/i.test(value);
const number = (value: unknown, min: number, max: number) =>
  typeof value === 'number' &&
  Number.isFinite(value) &&
  value >= min &&
  value <= max;
const ids = (values: unknown) =>
  Array.isArray(values) && values.length <= 100 && values.every(identifier);
function canvas(value: Canvas) {
  const bg = value?.background;
  return (
    value &&
    Number.isInteger(value.width) &&
    Number.isInteger(value.height) &&
    number(value.width, 1, 16384) &&
    number(value.height, 1, 16384) &&
    ['landscape', 'portrait', 'square', 'custom'].includes(value.orientation) &&
    (bg?.type === 'transparent' ||
      (bg?.type === 'solid' && color(bg.color)) ||
      (bg?.type === 'gradient' &&
        color(bg.from) &&
        color(bg.to) &&
        number(bg.angle, -360, 360)))
  );
}
export function validateScene(scene: Scene, kind: Kind, assets: Set<string>) {
  const allowed: readonly string[] = layerTypes[kind];
  if (
    !canvas(scene.canvas) ||
    !Array.isArray(scene.layouts) ||
    !scene.layouts.length ||
    scene.layouts.length > 16 ||
    !ids(scene.compatibility?.targetDeviceProfileIds) ||
    !ids(scene.compatibility?.requiredCapabilities)
  )
    throw Error('画布、布局或兼容性无效。');
  const layouts = new Set<string>();
  for (const layout of scene.layouts) {
    if (
      !identifier(layout?.id) ||
      layouts.has(layout.id) ||
      typeof layout.name !== 'string' ||
      !layout.name.trim() ||
      layout.name.length > 120 ||
      (layout.canvas && !canvas(layout.canvas)) ||
      (layout.deviceProfileId !== null &&
        !identifier(layout.deviceProfileId)) ||
      !Array.isArray(layout.layers) ||
      layout.layers.length > 256
    )
      throw Error('布局无效。');
    layouts.add(layout.id);
    const layers = new Set<string>();
    for (const layer of layout.layers) {
      const t = layer?.transform;
      if (
        !identifier(layer?.id) ||
        layers.has(layer.id) ||
        !allowed.includes(layer.type) ||
        typeof layer.visible !== 'boolean' ||
        typeof layer.locked !== 'boolean' ||
        !number(layer.opacity, 0, 1) ||
        !number(t?.x, -65536, 65536) ||
        !number(t?.y, -65536, 65536) ||
        !number(t?.width, 1, 16384) ||
        !number(t?.height, 1, 16384) ||
        !number(t?.rotation, -360, 360) ||
        !color(layer.color) ||
        typeof layer.text !== 'string' ||
        layer.text.length > 4000 ||
        (layer.groupId !== null && !identifier(layer.groupId)) ||
        (layer.assetId !== null && !assets.has(layer.assetId)) ||
        (layer.capability !== null && !identifier(layer.capability))
      )
        throw Error('图层或素材引用无效。');
      layers.add(layer.id);
    }
  }
  if (!layouts.has(scene.defaultLayoutId)) throw Error('默认布局不存在。');
  // Copy only declared fields into the stored document.
  const copyCanvas = ({
    width,
    height,
    orientation,
    background,
  }: Canvas): Canvas => ({
    width,
    height,
    orientation,
    background:
      background.type === 'solid'
        ? { type: 'solid', color: background.color }
        : background.type === 'gradient'
          ? {
              type: 'gradient',
              from: background.from,
              to: background.to,
              angle: background.angle,
            }
          : { type: 'transparent' },
  });
  return {
    canvas: copyCanvas(scene.canvas),
    defaultLayoutId: scene.defaultLayoutId,
    layouts: scene.layouts.map(
      ({ id, name, deviceProfileId, canvas, layers }) => ({
        id,
        name,
        deviceProfileId,
        ...(canvas ? { canvas: copyCanvas(canvas) } : {}),
        layers: layers.map(
          ({
            id,
            type,
            visible,
            locked,
            opacity,
            transform,
            groupId,
            assetId,
            text,
            color,
            capability,
            imageStyle,
          }) => {
            const { x, y, width, height, rotation } = transform;
            return {
              id,
              type,
              visible,
              locked,
              opacity,
              transform: { x, y, width, height, rotation },
              groupId,
              assetId,
              text,
              color,
              capability,
              ...(type === 'image' && imageStyle !== undefined
                ? { imageStyle: normalizeImageStyle(imageStyle) }
                : {}),
            };
          },
        ),
      }),
    ),
    compatibility: {
      targetDeviceProfileIds: [
        ...new Set(scene.compatibility.targetDeviceProfileIds),
      ],
      requiredCapabilities: [
        ...new Set(scene.compatibility.requiredCapabilities),
      ],
    },
  };
}
