import { makeElement } from '../data/editorCatalog';
import type { EditorThemeProject } from '../types/editor';

export function projectFromResource(manifest: EditorThemeProject, resourceId: string, version: string, templateId: string = crypto.randomUUID()): EditorThemeProject {
  if (manifest?.schema_version !== '2.0.0' ||
      !['color', 'gradient'].includes(manifest.bg?.kind) ||
      !Array.isArray(manifest.master) ||
      !manifest.master.every(element => ['clock', 'date', 'text', 'shape'].includes(element?.kind)) ||
      !Array.isArray(manifest.layouts) || !manifest.layouts.length ||
      manifest.layouts.some(layout => !layout.follow)) {
    throw new Error('此测试版支持纯色或渐变背景、且各规格跟随主布局的基础模板。');
  }
  const master = manifest.master.map(element => {
    const legacySize = (element as typeof element & { sz?: number }).sz;
    const defaults = makeElement(element.kind);
    const size = element.size ?? legacySize ?? defaults.size;
    return { ...defaults, ...element, size, a: element.a ?? defaults.a } as typeof element;
  });
  return {
    ...manifest, master, template_id: templateId, category: '主题',
    category_id: manifest.category_id ?? '', tags: manifest.tags ?? [],
    thumbnail_variants: {}, asset_manifest: [],
    cloudTemplateId: resourceId, cloudVersion: version, sourceOrigin: 'cloud', updated_at: Date.now(),
  };
}
