import type { DeviceInfo, ThemeItem } from '../data/themes';

const MEDIA_ASPECT_TOLERANCE = 0.005;

export function matchesDeviceSize(theme: ThemeItem, device: DeviceInfo, mode: 'exact' | 'fit' | 'direction' = 'exact'): boolean {
  const portrait = device.orientation === 'portrait';
  const width = portrait ? device.nativeHeight : device.nativeWidth;
  const height = portrait ? device.nativeWidth : device.nativeHeight;
  const matches = (w: number, h: number) => mode === 'direction'
    ? w > 0 && h > 0 && (w >= h) === (width >= height)
    : w === width && h === height;
  if (theme.editorProject) {
    return theme.editorProject.layouts.some(layout => matches(layout.size[0], layout.size[1]));
  }
  const dimensions = theme.sourceWidth && theme.sourceHeight
    ? [theme.sourceWidth, theme.sourceHeight]
    : theme.resolution.match(/\d+/g)?.map(Number);
  if (!dimensions) return false;
  const [mediaWidth, mediaHeight] = dimensions;
  if (matches(mediaWidth, mediaHeight)) return true;
  return mode === 'fit' && (theme.category === '壁纸' || theme.category === '视频') &&
    mediaWidth > 0 && mediaHeight > 0 && width > 0 && height > 0 &&
    (mediaWidth >= mediaHeight) === (width >= height) &&
    Math.abs((mediaWidth / mediaHeight) / (width / height) - 1) <= MEDIA_ASPECT_TOLERANCE;
}
