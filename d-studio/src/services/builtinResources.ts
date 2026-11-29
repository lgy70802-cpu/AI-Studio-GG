import type { ThemeItem } from '../data/themes';
import { readBuiltinResources } from './desktopBridge';
import { projectFromResource } from './resourceProject';

export async function loadBuiltinThemes(): Promise<ThemeItem[]> {
  const resources = await readBuiltinResources();
  return resources.map(resource => {
    const id = 'builtin-' + resource.id + '-' + resource.version;
    const project = resource.manifest
      ? { ...projectFromResource(resource.manifest, resource.id, resource.version, id), sourceOrigin: 'builtin' as const }
      : undefined;
    const [width, height] = project?.layouts[0].size ?? [resource.width!, resource.height!];
    const category = resource.kind === 'template' ? '主题' : resource.kind === 'video' ? '视频' : '壁纸';
    return {
      id, name: resource.name, displayName: resource.name, category, inLibrary: true, source: 'builtin',
      onlineResourceId: resource.id, onlineResourceVersion: resource.version,
      orientation: width >= height ? 'landscape' : 'portrait', resolution: width + ' × ' + height,
      sourceWidth: width, sourceHeight: height,
      imageUrl: resource.kind === 'image' ? resource.mediaUrl : resource.thumbnailUrl,
      thumbnailUrl: resource.thumbnailUrl,
      videoUrl: resource.kind === 'video' ? resource.mediaUrl : undefined,
      desktopStatic: resource.kind === 'video', durationSeconds: resource.durationSec,
      editorProject: project, author: 'PixBuddy', downloads: '', downloadCount: 0,
      publishedAt: 0, releasedLabel: '', addedAt: 0, addedLabel: '', lastUsedAt: 0, useCount: 0,
      durationMinutes: 0, inPlaylist: false, isFavorite: false, accentHex: '#6253E7',
    };
  });
}
