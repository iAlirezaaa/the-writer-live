/* MAYOR-387 — compare independent HR-DTM native pixels with the actual
 * released terrain sampler, not just the underlying bilinear raster.
 * Read-only evidence. No offset correction, geometry edit or datum claim.
 * HR-DTM DOI 10.5281/zenodo.24009736, DBGT 2014 Regione Lazio (CC BY 4.0).
 */
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {decodeDem,createHeightSampler,createTerrainSurfaceSampler} from '../web/civita-measured-terrain.js';
import {createScarpPlan} from '../web/civita-scarp-refinement.mjs';
import {createSegmentScarpPlan} from '../web/civita-scarp-segments.mjs';
import {buildOuterSeamPlan,extendOuterScarpPlan} from '../web/civita-dem-seam.mjs';

const median=a=>{const s=[...a].sort((x,y)=>x-y),i=s.length>>1;return s.length%2?s[i]:(s[i-1]+s[i])/2};
const summary=a=>a.length?{count:a.length,medianM:median(a),medianAbsoluteM:median(a.map(Math.abs)),rmseM:Math.sqrt(a.reduce((s,x)=>s+x*x,0)/a.length)}:null;
// Same ROI-limited affine fit as civita_hrdtm_compare_base.py, explicit E,N order.
export function local(e,n){
 const de=e-7009296.705,dn=n-4714263.455;
 return [-16.34582184650189+1.0014977650187733*de+.0013437307225373444*dn,
  22.180239669160287+.0013797095103982783*de-1.0014996485833347*dn];
}
export function screen(native,baseAt,surfaceAt,ref){
 const [c0,r0,c1,r1]=native.window,[e0,n0]=native.gridOriginPixelCenter,w=c1-c0,h=r1-r0,v=native.rowMajorElevationsM;
 if(native.sourceDoi!=='10.5281/zenodo.24009736'||![6875,7794].includes(native.metadata.epsg)||native.metadata.spacingM!==5||
 !Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<1||h<1||w*h>100000||v.length!==w*h||
 ![e0,n0,ref].every(Number.isFinite)||e0<7008594||e0+(w-1)*5>7009999||n0-(h-1)*5<4713647||n0>4714880)throw Error('unexpected native grid');
 const groups=new Map(),rows=[],blocks=new Map();let missing=0,outside=0,unpaired=0;
 const push=(k,a,b,d)=>{if(!groups.has(k))groups.set(k,[[],[],[]]);const g=groups.get(k);g[0].push(a);g[1].push(b);g[2].push(d)};
 for(let j=0;j<h;j++)for(let i=0;i<w;i++){
  const idx=j*w+i,y=v[idx];if(!Number.isFinite(y)){missing++;continue;}
  const [x,z]=local(e0+i*5,n0-j*5),base=baseAt(x,z),surface=surfaceAt(x,z);
  if(!Number.isFinite(base)&&!Number.isFinite(surface)){outside++;continue;}
  if(!Number.isFinite(base)||!Number.isFinite(surface)){unpaired++;continue;}
  const a=y-(base+ref),b=y-(surface+ref),d=surface-base;
  push('all',a,b,d);push((z<0?'north':'south')+'-'+(x<0?'west':'east'),a,b,d);
  let grade=null;
  if(i>0&&i<w-1&&j>0&&j<h-1){const n=[v[idx-1],v[idx+1],v[idx-w],v[idx+w]];if(n.every(Number.isFinite))grade=Math.hypot((n[1]-n[0])/10,(n[3]-n[2])/10);}
  if(grade!==null)push(grade>=.5?'steep':'moderate',a,b,d);
  if(Math.abs(d)>.05)push('runtime-adjusted>5cm',a,b,d);
  const bx=Math.floor(x/50),bz=Math.floor(z/50),key=bx+','+bz;
  if(!blocks.has(key))blocks.set(key,{bx,bz,values:[]});blocks.get(key).values.push(b);
  rows.push({i,j,x,z,baseResidualM:a,surfaceResidualM:b,renderedMinusBaseM:d,grade});
 }
 if(!rows.length)throw Error('no paired coverage');
 const blockRows=[...blocks.values()].map(({bx,bz,values})=>({bx,bz,count:values.length,medianM:median(values)}));
 // Spatially separated 50m checkerboard blocks, not a datum estimate.
 const train=blockRows.filter(b=>b.count>=10&&(b.bx+b.bz)%2===0);
 const hold=blockRows.filter(b=>b.count>=10&&(b.bx+b.bz)%2!==0);
 const candidate=train.length?median(train.map(b=>b.medianM)):null;
 return {sourceDoi:native.sourceDoi,verticalDatumVerified:false,geometryApproved:false,missing,outside,unpaired,
 groups:Object.fromEntries([...groups].map(([k,g])=>[k,{base:summary(g[0]),rendered:summary(g[1]),renderedMinusBase:summary(g[2])}])),
 blockSizeM:50,blocks:blockRows,diagnosticOnly:{trainBlocks:train.length,holdoutBlocks:hold.length,medianTrainM:candidate,
 holdoutBefore:summary(hold.map(b=>b.medianM)),holdoutAfterDiagnostic:candidate===null?null:summary(hold.map(b=>b.medianM-candidate))},rows};
}
function fixture(){
 const n={sourceDoi:'10.5281/zenodo.24009736',metadata:{epsg:6875,spacingM:5},window:[0,0,2,2],gridOriginPixelCenter:[7009296,4714263],rowMajorElevationsM:[100,102,null,104]};
 const r=screen(n,()=>99,()=>101,0);assert.equal(r.groups.all.base.count,3);assert.equal(r.missing,1);assert.equal(r.groups.all.base.medianM,3);assert.equal(r.groups.all.rendered.medianM,1);assert.equal(r.groups.all.renderedMinusBase.medianM,2);assert.equal(r.geometryApproved,false);
 assert.throws(()=>screen({...n,metadata:{epsg:4326,spacingM:5}},()=>0,()=>0,0));
 assert.throws(()=>screen(n,()=>NaN,()=>NaN,0));
 console.log('HRDTM-RENDERED-FIXTURE-OK');
}
fixture();
if(process.argv[2]){
 const file=n=>new URL('../web/data/'+n,import.meta.url);
 const data=JSON.parse(readFileSync(file('civita-dbt.json'),'utf8')),walks=JSON.parse(readFileSync(file('civita-walks.json'),'utf8'));
 const load=k=>{const g=data.dem[k],b=readFileSync(file(g.file));return decodeDem(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),g,data.dem.encoding)};
 const inner=load('inner'),outer=load('outer'),scarp=createSegmentScarpPlan(inner,data,walks,createScarpPlan);
 const seam=extendOuterScarpPlan(outer,buildOuterSeamPlan(inner,outer),data,walks,createScarpPlan,createSegmentScarpPlan);
 assert(seam,'expected stitched terrain');
 const result=screen(JSON.parse(readFileSync(process.argv[2],'utf8')),createHeightSampler(inner,outer),createTerrainSurfaceSampler(inner,outer,scarp,seam),data.reference_elevation_m);
 const {rows,...small}=result;
 console.log('HRDTM-RENDERED-RESIDUAL',JSON.stringify(small));
 if(process.argv[3])writeFileSync(process.argv[3],JSON.stringify(result),{flag:'wx'});
}
