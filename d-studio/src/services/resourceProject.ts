import { makeElement } from '../data/editorCatalog';
import type { EditorThemeProject } from '../types/editor';

const supportedLayers = new Set(['clock', 'date', 'text', 'shape']);

export function projectFromResource(manifest: EditorThemeProject, resourceId: string, version: string, templateId: string = crypto.randomUUID()): EditorThemeProject {
  if (manifest?.schema_version !== '2.0.0' ||
      !['color', 'gradient'].includes(manifest.bg?.kind) ||
      !Array.isArray(manifest.master) ||
      !manifest.master.every(element => supportedLayers.has(element?.kind)) ||
      !Array.isArray(manifest.layouts) || !manifest.layouts.length ||
      manifest.layouts.some(layout => !Array.isArray(layout?.size) || layout.size.length !== 2 ||
        layout.size.some(size => !Number.isInteger(size) || size < 1 || size > 8192) ||
        (layout.elements && (!Array.isArray(layout.elements) || !layout.elements.every(element => supportedLayers.has(element?.kind)))))) {
    throw new Error('此版本支持纯色或渐变背景以及时钟、日期、文字和形状图层的在线模板。');
  }
  const normalizeLayers = (elements: typeof manifest.master) => elements.map(element => {
    const legacySize = (element as typeof element & { sz?: number }).sz;
    const defaults = makeElement(element.kind);
    const size = element.size ?? legacySize ?? defaults.size;
    return { ...defaults, ...element, size, a: element.a ?? defaults.a } as typeof element;
  });
  return {
    ...manifest, master: normalizeLayers(manifest.master), template_id: templateId, category: '主题',
    layouts: manifest.layouts.map(layout => layout.elements ? { ...layout, elements: normalizeLayers(layout.elements) } : layout),
    category_id: manifest.category_id ?? '', tags: manifest.tags ?? [],
    thumbnail_variants: {}, asset_manifest: [],
    cloudTemplateId: resourceId, cloudVersion: version, sourceOrigin: 'cloud', updated_at: Date.now(),
  };
}
