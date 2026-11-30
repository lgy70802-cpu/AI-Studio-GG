import type { ImageStyle } from './image.js';

export const layerTypes = {
  wallpaper: ['image', 'video', 'text', 'shape', 'motion'],
  theme: [
    'image',
    'video',
    'text',
    'shape',
    'clock',
    'date',
    'motion',
    'widget',
    'plugin',
  ],
  clock: ['clock', 'date', 'text', 'shape', 'image'],
  plugin: [],
} as const;

export type Kind = keyof typeof layerTypes;
export type LayerType = (typeof layerTypes.theme)[number];
export type Layer = {
  id: string;
  type: LayerType;
  visible: boolean;
  locked: boolean;
  opacity: number;
  transform: {
    x: number;
    y: number;
    width: number;
    height: number;
    rotation: number;
  };
  groupId: string | null;
  assetId: string | null;
  text: string;
  color: string;
  capability: string | null;
  imageStyle?: ImageStyle;
};
export type Canvas = {
  width: number;
  height: number;
  orientation: 'landscape' | 'portrait' | 'square' | 'custom';
  background:
    | { type: 'transparent' }
    | { type: 'solid'; color: string }
    | { type: 'gradient'; from: string; to: string; angle: number };
};
export interface Scene {
  canvas: Canvas;
  defaultLayoutId: string;
  layouts: {
    id: string;
    name: string;
    deviceProfileId: string | null;
    canvas?: Canvas;
    layers: Layer[];
  }[];
  compatibility: {
    targetDeviceProfileIds: string[];
    requiredCapabilities: string[];
  };
}
export interface AssetReference {
  assetId: string;
  fileId: string;
}
export function initialScene(): Scene {
  return {
    canvas: {
      width: 1920,
      height: 462,
      orientation: 'landscape',
      background: { type: 'transparent' },
    },
    defaultLayoutId: 'main',
    layouts: [
      { id: 'main', name: '主布局', deviceProfileId: null, layers: [] },
    ],
    compatibility: { targetDeviceProfileIds: [], requiredCapabilities: [] },
  };
}
