import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { buildCreativePackage, preflight, sha256 } from '../server/services/creativePackage.js';
import { createDocument, editableDocument } from '../src/shared/creative.js';

const document = editableDocument(createDocument('theme','M4 fixture'));
document.canvas.background = {type:'solid',color:'#112233'};
document.layouts[0].layers.push({
  id:'rect',type:'shape',visible:true,locked:false,opacity:0.8,
  transform:{x:192,y:46.2,width:384,height:92.4,rotation:10},
  color:'#ff0000',text:'',assetId:null,capability:null,groupId:null,
});
const target={id:'d92-test',model:'D92',width:1920,height:462,orientation:'landscape'};
const source={id:'fixture',revision:2,checksum:sha256(JSON.stringify(document))};
const first=await buildCreativePackage(document,'main',target,source);
const second=await buildCreativePackage(document,'main',target,source);
assert.equal(first.checksum,second.checksum);
const zip=await JSZip.loadAsync(first.bytes);
const body=await zip.file('theme.json')!.async('nodebuffer');
const manifest=JSON.parse(await zip.file('manifest.json')!.async('string'));
assert.equal(manifest.files[0].sha256,sha256(body));
assert.deepEqual(manifest.source,source);
const theme=JSON.parse(body.toString());
assert.equal(theme.master[0].x,10);
assert.equal(theme.master[0].w,20);
assert.equal(theme.master[0].rot,10);
assert.deepEqual(theme.dependencies,[]);
assert.ok(preflight(document,'main',{...target,width:640}).blockers.length);
document.layouts[0].layers[0].type='image';
await assert.rejects(buildCreativePackage(document,'main',target,source),/rect/);
console.log('PASS deterministic template ZIP, provenance, SHA-256, geometry and fail-closed preflight');
