import { createHash } from 'node:crypto';
import JSZip from 'jszip';
import type { DocumentV2 } from '../../src/shared/creative.js';
import { parseThemePackageBuffer, validateAndUpgradeThemeJson } from './templatePackage.js';

export type DeviceTarget = { id: string; model: string; width: number; height: number; orientation: string };
export const sha256 = (data: Buffer | string) => createHash('sha256').update(data).digest('hex');

export function preflight(document: DocumentV2, layoutId: string, target: DeviceTarget) {
  const blockers: string[] = [];
  const layout = document.layouts.find(item => item.id === layoutId);
  const canvas = layout?.canvas ?? document.canvas;
  if (!layout) blockers.push('布局不存在。');
  if (canvas.width !== target.width || canvas.height !== target.height ||
      (layout?.deviceProfileId && layout.deviceProfileId !== target.id) ||
      (document.compatibility.targetDeviceProfileIds.length && !document.compatibility.targetDeviceProfileIds.includes(target.id)))
    blockers.push('目标设备与布局不匹配。');
  if (document.kind !== 'theme') blockers.push('当前样包构建器仅支持基础主题。');
  if (canvas.background.type === 'transparent') blockers.push('基础模板需要纯色或渐变背景。');
  if (document.compatibility.requiredCapabilities.length) blockers.push('基础模板不支持附加运行能力。');
  for (const layer of layout?.layers ?? []) {
    if (!layer.visible) continue;
    if (layer.type !== 'shape' || layer.assetId !== null || layer.capability !== null)
      blockers.push('图层 '+layer.id+' 暂无经过验证的发布映射。');
  }
  return { blockers, warnings: ['样包待在 0.2.100 和 D92 实测。'] };
}

export async function buildCreativePackage(document: DocumentV2, layoutId: string, target: DeviceTarget,
  source: { id: string; revision: number; checksum: string }) {
  const report = preflight(document, layoutId, target);
  if (report.blockers.length) throw Error(report.blockers.join(' '));
  const layout = document.layouts.find(item => item.id === layoutId)!;
  const canvas = layout.canvas ?? document.canvas;
  const bg = canvas.background;
  const { manifest } = validateAndUpgradeThemeJson({
    schema_version: '2.0.0',
    template_id: source.id,
    name: document.name,
    description: document.description,
    version: '0.0.' + source.revision,
    min_client_version: '0.2.100',
    supported_devices: [target.model],
    layouts: [{deviceModel:target.model,size:[target.width,target.height],follow:true}],
    bg: bg.type === 'gradient' ? {kind:'gradient',g1:bg.from,g2:bg.to,angle:bg.angle,dim:0}
      : {kind:'color',color:bg.type==='solid'?bg.color:'#000000',dim:0},
    master: layout.layers.filter(layer=>layer.visible).map(layer=>{
      const t=layer.transform;
      return {id:layer.id,kind:'shape',a:'tl',sh:'rect',radius:0,color:layer.color,alpha:layer.opacity,
        x:t.x/canvas.width*100,y:t.y/canvas.height*100,w:t.width/canvas.width*100,h:t.height/canvas.height*100,rot:t.rotation};
    }),
  });
  const body=Buffer.from(JSON.stringify(manifest));
  const date=new Date('2000-01-01T00:00:00Z');
  const zip=new JSZip();
  zip.file('theme.json',body,{date});
  zip.file('manifest.json',JSON.stringify({
    source, target, files:[{path:'theme.json',sha256:sha256(body),sizeBytes:body.length}],
  }),{date});
  const bytes=await zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'});
  await parseThemePackageBuffer(bytes,'sample.d92pkg');
  return {bytes,checksum:sha256(bytes)};
}
