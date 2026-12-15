/* Terrain source-grid to Three.js mapped relief, no fabricated ground contact.
 * Offline fixture; actual AWS DEM raster is separately checked in Pages CI.
 */
import assert from 'node:assert/strict';
import {buildSurveyMassingFallback,stageSurveyBuildings,stageSurveyLayer} from '../web/town-civita.js';
import {drapeWoodlandWeight,terrainMaterial,cliffSectorStudy} from '../web/civita-measured-terrain.js';
import {readFileSync} from 'node:fs';
import {sampleCivitaTerrain,applyCivitaTerrainToMap,CIVITA_TERRAIN_ATTRIBUTION} from '../web/civita-terrain.js';
import {MAP_TILES,MAP_ZOOM,mapTileRect,tileLon,tileLat,CIVITA_ORIGIN,civitaToGeo,geoToCivita} from '../web/civita-geo.mjs';
const src=readFileSync(new URL('../web/vendor/three.module.js',import.meta.url),'utf8');
const THREE=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
const bounds={west:tileLon(34972),east:tileLon(34974),north:tileLat(24173),south:tileLat(24174)};
const cols=97,rows=49;
const fake={
 source:{provider:'Mapzen Terrain Tiles (AWS Open Data)',ground_contact_verified:false,
  terrain_surveyed_in_field:false,attribution:CIVITA_TERRAIN_ATTRIBUTION},
 bounds,columns:cols,rows,
 origin_elevation_m:415.28,min_relative_m:-24,max_relative_m:0,
 relative_heights_m:Array.from({length:cols*rows},(_,i)=>-(Math.floor(i/cols))*.5)
};
assert.equal(fake.relative_heights_m.length,4753);
assert.ok(Math.abs(sampleCivitaTerrain(fake,bounds.north,bounds.west))<1e-8);
assert.ok(sampleCivitaTerrain(fake,bounds.south,bounds.east)<-23);
const local=geoToCivita(CIVITA_ORIGIN.latitude,CIVITA_ORIGIN.longitude);
assert.equal(local.x,0);assert.equal(local.z,0);
const reverted=civitaToGeo(local.x,local.z);
assert.ok(Math.abs(reverted.latitude-CIVITA_ORIGIN.latitude)<1e-8);
assert.ok(Math.abs(reverted.longitude-CIVITA_ORIGIN.longitude)<1e-8);
const scene=new THREE.Group(),writer=new THREE.Group();writer.name='writer-character-unchanged';scene.add(writer);
const tiles=MAP_TILES.map(([x,y])=>{
 const r=mapTileRect(x,y,MAP_ZOOM);
 const t=new THREE.Mesh(new THREE.PlaneGeometry(r.width,r.depth),new THREE.MeshBasicMaterial());
 t.position.set(r.x,-.12,r.z);t.rotation.x=-Math.PI/2;
 scene.add(t);return t;
});
const old=tiles.map(t=>t.geometry);
const result=applyCivitaTerrainToMap(THREE,tiles,fake,{subdivisions:16});
assert.equal(result.geometryCount,2);
assert.equal(result.verifiedGroundContact,false);
assert.equal(result.centerElevationM,415.28);
assert.ok(tiles.every((t,i)=>t.geometry!==old[i]));
assert.ok(tiles.every(t=>t.geometry.attributes.position.count===289));
assert.ok(tiles.every(t=>t.userData.terrainSurveyedAt5m===false));
assert.equal(writer.parent,scene);
assert.equal(writer.children.length,0);
const allHeights=tiles.flatMap(t=>Array.from({length:t.geometry.attributes.position.count},(_,i)=>t.geometry.attributes.position.getZ(i)));
assert.ok(Math.max(...allHeights)-Math.min(...allHeights)>2);
assert.throws(()=>applyCivitaTerrainToMap(THREE,tiles,{...fake,source:{provider:'unknown'}}));
assert.equal(sampleCivitaTerrain(fake,bounds.north+1,bounds.west),null);
console.log('CIVITA-TERRAIN-THREE-OK',JSON.stringify({
 rasterTiles:2,terrainVertices:allHeights.length,relativeElevationSpanM:(Math.max(...allHeights)-Math.min(...allHeights)).toFixed(1),
 cityWriterAppearanceUnchanged:writer.parent===scene,surveyed5m:false
}));

// MAYOR-148: exercise the actual material injection without pretending to compile GLSL.
const cliff=terrainMaterial(THREE,-3),shader={uniforms:{},vertexShader:'#include <common>\n#include <fog_vertex>',fragmentShader:'#include <common>\n#include <color_fragment>\n#include <normal_fragment_maps>'};
cliff.onBeforeCompile(shader);
assert.equal(shader.uniforms.civitaStreetY.value,-3);
assert.ok(shader.fragmentShader.includes('vec2 cliffXZ=vCivitaPos.xz;'));
assert.ok(!shader.fragmentShader.includes('vCivitaPos.x+vCivitaPos.z'));
assert.ok(shader.fragmentShader.includes('float mineral=')&&shader.fragmentShader.includes('vec3 cobble='));
assert.ok(shader.vertexShader.includes('vCivitaNormal=normalize'));
assert.equal(cliff.transparent,false);
assert.ok(shader.fragmentShader.includes('float cliffFace=')&&shader.fragmentShader.includes('float fineFace=')&&shader.fragmentShader.includes('vec3 coarseGradient=civitaNoiseGradient(')&&shader.fragmentShader.includes('vec3 fineGradient=civitaNoiseGradient('),'multi-scale world-space cliff study');
console.log('CIVITA-CLIFF-MATERIAL-INJECTION-OK');

// MAYOR-157: run the actual emergency mesh builder with licensed survey input.
const dbt=JSON.parse(readFileSync(new URL('../web/data/civita-dbt.json',import.meta.url),'utf8'));
const walks=JSON.parse(readFileSync(new URL('../web/data/civita-walks.json',import.meta.url),'utf8'));
const fallback=buildSurveyMassingFallback(THREE,dbt,()=>NaN,walks.passages||[]);
assert.ok(fallback.children.length>450);
const exclude=new Set(['VT334_0000036750-253',...(walks.passages||[]).flatMap(p=>p.volumes.map(v=>v.volume))]);
const byId=new Map(dbt.volumes.map(v=>[v.id,v]));
for(const mesh of fallback.children){
 const v=byId.get(mesh.userData.sourceId);assert.ok(v&&!exclude.has(v.id));
 assert.equal(mesh.userData.physicalCollider,false);
 const box=new THREE.Box3().setFromObject(mesh);
 // Flat unless the existing survey point supports an explicitly interpretive roof.
 const study=mesh.userData.roofStudy;
 const expectedRoofY=study?.interpretive===true?v.roof_point_y:v.eave_y;
 if(study?.interpretive===true)assert.ok(Number.isFinite(v.roof_point_y)&&v.roof_point_y-v.eave_y>.5&&v.roof_point_y-v.eave_y<5);
 assert.ok(Number.isFinite(expectedRoofY)&&Math.abs(box.max.y-expectedRoofY)<.001);
 assert.ok(box.min.y<=v.base_y);
 assert.ok(Math.abs(box.min.x-Math.min(...v.ring.map(p=>p[0])))<.001);
 assert.ok(Math.abs(box.max.z-Math.max(...v.ring.map(p=>p[1])))<.001);
}
assert.equal(fallback.userData.volumes,fallback.children.length);
assert.ok(shader.fragmentShader.includes('float vertical=')&&shader.fragmentShader.includes('slope-normal*dot(normal,slope)'));
console.log('CIVITA-SURVEY-FALLBACK-OK',JSON.stringify(fallback.userData));

// MAYOR-158: optional route snapshot may be absent; never seal the known
// surveyed gate passage or replace the protected authored room with a box.
const noWalks=buildSurveyMassingFallback(THREE,dbt,()=>NaN);
assert.ok(noWalks.children.length>450);
for(const id of ['VT334_0000036750-253','VT334_0000036755-260']){
 assert.ok(noWalks.userData.excluded.includes(id));
 assert.ok(!noWalks.children.some(o=>o.userData.sourceId===id));
}
const retained=new THREE.Group(),last=new THREE.Group();
retained.add(last);
const disposable=new THREE.BoxGeometry(1,1,1);let disposed=0;
disposable.addEventListener('dispose',()=>disposed++);
assert.throws(()=>stageSurveyBuildings(THREE,retained,staging=>{
 const partial=new THREE.Group();staging.add(partial);
 partial.add(new THREE.Mesh(disposable,new THREE.MeshBasicMaterial()));
 throw new Error('injected renderer failure');
}),/injected renderer failure/);
assert.equal(disposed,1);assert.deepEqual(retained.children,[last]);
assert.throws(()=>stageSurveyBuildings(THREE,retained,staging=>{
 const partial=new THREE.Group();staging.add(partial);return {layer:partial,counts:{volumes:1}};
},()=>{throw new Error('injected preparation failure');}),/injected preparation failure/);
assert.deepEqual(retained.children,[last]);
const recovered=stageSurveyBuildings(THREE,retained,staging=>{
 const layer=new THREE.Group();staging.add(layer);return {layer,counts:{volumes:508}};
});
assert.equal(recovered.layer.parent,retained);
assert.deepEqual(retained.children,[last,recovered.layer]);
console.log('CIVITA-SURVEY-RECOVERY-OK',JSON.stringify({noWalks:noWalks.children.length,injectedBuildFailure:true,injectedPreparationFailure:true,recovered:true}));

// The garden fixture must execute in the existing city data-regression gate.
await import('./civita_gardens_probe.mjs');

// MAYOR-178: bounded reference-driven appearance weights, not surveyed geology.
{
 assert.equal(cliffSectorStudy(-78,0).capDepth,3);
 assert.equal(cliffSectorStudy(65,0).capDepth,24.5);
 assert.equal(cliffSectorStudy(0,-40).layered,1);
 assert.equal(cliffSectorStudy(0,40).layered,0);
 assert.equal(cliffSectorStudy(-300,0).weight,0);
 assert.equal(cliffSectorStudy(0,300).weight,0);
 assert.equal(cliffSectorStudy(NaN,0).weight,0);
 for(let x=-200;x<=200;x+=5)for(let z=-150;z<=150;z+=5){const a=cliffSectorStudy(x,z);assert.ok(a.weight>=0&&a.weight<=1&&a.capDepth>=3&&a.capDepth<=24.5&&a.layered>=0&&a.layered<=1);}
 assert.ok(shader.fragmentShader.includes('float sectorWeight=')&&shader.fragmentShader.includes('float northLayered=')&&shader.fragmentShader.includes('float capMix='));
 console.log('CIVITA-CLIFF-SECTOR-STUDY-OK');
}

 // MAYOR-192: real material injection checks; the browser gate compiles/renders GLSL.
 {
  const f=shader.fragmentShader;
  assert.ok(f.includes('if(steep>0.0||mineralBlend>0.0)')&&f.includes('if(st>0.0)'));
  assert.ok(f.includes('fractureX=')&&f.includes('fractureZ=')&&f.includes('fractureEdge='));
  assert.ok(f.includes('paved>.001 && px>=1.1'));
  assert.ok(f.indexOf('float px=length(fwidth(sp));')<f.indexOf('paved>.001 && px>=1.1'));
  // Compare original distant colour algebra against the new constant branch.
  const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
  for(const px of [1.1,1.5,5,50])for(const cell of [0,.25,.5,1])for(const edge of [0,.04,.17,1]){
   const visible=1-smooth(.35,1.1,px),joint=(1-smooth(.04,.17,edge))*visible;
   for(const [a,b] of [[.16,.32],[.145,.29],[.12,.245]]){
    const mid=(a+b)/2,old=(mid*(1-visible)+(a+(b-a)*cell)*visible)*(1-joint*.38);
    assert.equal(old,mid);
   }
  }
  console.log('CIVITA-CLIFF-RENDER-BUDGET-OK');
 }

// MAYOR-210: soft woodland palette classification, not an exact polygon mask.
// Source colors from build_civita_dbt.py paint(), hillshade .45–1.2.
{
 const srgb=v=>{const s=Math.min(255,Math.max(0,v))/255;return s<=.04045?s/12.92:((s+.055)/1.055)**2.4;};
 for(const shade of [.45,.72,1.2]){
  const w=rgb=>drapeWoodlandWeight(...rgb.map(v=>srgb(Math.round(v*shade))));
  assert.ok(w([58,74,44])>.75,'woodland under hillshade');
  for(const rgb of [[104,112,66],[134,132,84],[146,134,86],[128,122,112],[150,138,118],[168,140,104],[176,170,156]])assert.equal(w(rgb),0,'non-woodland source class');
 }
 assert.equal(drapeWoodlandWeight(.04,.07,.02,false),0,'missing drape cannot invent cover');
 assert.equal(drapeWoodlandWeight(NaN,.07,.02),0);
 const shader={uniforms:{},vertexShader:'#include <common>\n#include <fog_vertex>',fragmentShader:'#include <common>\n#include <color_fragment>\n#include <normal_fragment_maps>'};
 terrainMaterial(THREE,-3).onBeforeCompile(shader);
 assert.ok(shader.fragmentShader.includes('woodland=smoothstep(0.135,0.21')&&shader.fragmentShader.includes('forestCover')&&shader.fragmentShader.includes('#ifdef USE_MAP'));
 assert.ok(!shader.fragmentShader.includes('float scrub='),'unmapped random scrub removed');
 console.log('CIVITA-WOODLAND-DRAPE-PALETTE-OK');
}


 // MAYOR-211: conservative 25-sample drape coverage, not a new survey.
 {
 const {woodlandUnderstoryPlan}=await import('../web/civita-measured-terrain.js');
 const grid={extent:[-400,-100,-220,100]},flat=()=>-30,yes=()=>1;
 const full=woodlandUnderstoryPlan(grid,yes,flat);
 assert.ok(full.length>0&&full.length<=480);
 assert.deepEqual(full,woodlandUnderstoryPlan(grid,yes,flat));
 assert.equal(woodlandUnderstoryPlan(grid,()=>NaN,flat).length,0);
 assert.equal(woodlandUnderstoryPlan(grid,()=>.5,flat).length,0);
 assert.equal(woodlandUnderstoryPlan(grid,yes,(x,z)=>x).length,0);
 const partial=woodlandUnderstoryPlan(grid,(x,z)=>x<-300?1:0,flat,{paths:[{points:[[-400,0],[-220,0]]}]});
 assert.ok(partial.length>0&&partial.length<full.length);
 for(const p of partial){assert.ok(p.x+p.radius<-300);assert.ok(Math.abs(p.z)>=p.radius+3);}
 const empty=woodlandUnderstoryPlan({extent:[-100,-90,150,60]},yes,flat);assert.equal(empty.length,0);
 const blocked=woodlandUnderstoryPlan(grid,yes,flat,{volumes:[{ring:[[-400,-100],[-220,-100],[-220,100],[-400,100]]}]});assert.equal(blocked.length,0);
 console.log('CIVITA-WOODLAND-UNDERSTORY-PLAN-OK',full.length);
 }

// MAYOR-212: projected woodland cannot be blindly smeared up exposed cliff triangles.
{
 const shader={uniforms:{},vertexShader:'#include <common>\n#include <fog_vertex>',fragmentShader:'#include <common>\n#include <color_fragment>\n#include <normal_fragment_maps>'};
 terrainMaterial(THREE,-3).onBeforeCompile(shader);
 const f=shader.fragmentShader;
 assert.ok(f.includes('woodlandUp=length(faceCross)>.00001?abs(faceNormal.y):abs(vCivitaNormal.y)'));
 assert.ok(f.includes('woodland*woodlandFaceSupport*(.58+.28*clumps)'));
 const support=y=>{const t=Math.max(0,Math.min(1,(y-.26)/(.70-.26)));return t*t*(3-2*t);};
 assert.equal(support(0),0);assert.equal(support(.26),0);assert.equal(support(.70),1);assert.equal(support(1),1);assert.ok(support(.5)>0&&support(.5)<1);
 console.log('CIVITA-WOODLAND-CLIFF-FACE-SUPPORT-OK');
}

// MAYOR-213: test local lobe support on sloping terrain and fail closed on missing height.
{
 const {woodlandLobes}=await import('../web/civita-measured-terrain.js');
 const patch={x:20,z:30,y:0,tone:0};
 const slope=(x,z)=>x*.25+z*.1;
 const lobes=woodlandLobes(patch,slope);
 assert.equal(lobes.length,2);assert.notEqual(lobes[0].ground,lobes[1].ground);
 for(const l of lobes){assert.ok(Math.abs(l.y-slope(l.x,l.z)-.65)<1e-9);assert.ok(Math.hypot(l.x-patch.x,l.z-patch.z)+2.65<=3.4);assert.ok(l.y-l.sy<l.ground);}
 assert.deepEqual(woodlandLobes(patch,()=>NaN),[]);
 console.log('CIVITA-WOODLAND-LOCAL-SUPPORT-OK');
}

// MAYOR-214: narrow, source-supported woodland bands use smaller meshes;
// no relaxed colour, clearance or slope-angle gate.
{
 const {woodlandUnderstoryPlan,woodlandLobes}=await import('../web/civita-measured-terrain.js');
 const grid={extent:[-350,-50,-250,50]},flat=()=>-30;
 const narrow=woodlandUnderstoryPlan(grid,(x,z)=>Math.abs(z)<2?1:0,flat);
 assert.ok(narrow.length>0&&narrow.every(p=>p.radius===1.5));
 assert.ok(narrow.every(p=>Math.abs(p.z)+p.radius<2));
 assert.equal(woodlandUnderstoryPlan(grid,(x,z)=>Math.abs(z)<2?1:0,(x,z)=>z).length,0);
 assert.equal(woodlandUnderstoryPlan(grid,(x,z)=>Math.abs(z)<2?1:0,flat,{paths:[{points:[[-350,0],[-250,0]]}]}).length,0);
 for(const p of narrow)for(const l of woodlandLobes(p,flat)){
  assert.ok(Math.hypot(l.x-p.x,l.z-p.z)+Math.max(l.sx,l.sz)<=p.radius+1e-9);
  assert.ok(l.y-l.sy<l.ground);
 }
 console.log('CIVITA-WOODLAND-ADAPTIVE-FOOTPRINT-OK',narrow.length);
}

// MAYOR-216: shifted narrow woodland band missed by the original 7m lattice.
{
 const {woodlandUnderstoryPlan}=await import('../web/civita-measured-terrain.js');
 const grid={extent:[-350,-50,-250,50]},flat=()=>-30;
 const mask=(x,z)=>Math.abs(z-3.5)<2?1:0;
 const p=woodlandUnderstoryPlan(grid,mask,flat);
 assert.ok(p.length>0&&p.every(a=>a.radius===1.5&&a.z===3.5));
 assert.deepEqual(p,woodlandUnderstoryPlan(grid,mask,flat));
 assert.equal(woodlandUnderstoryPlan(grid,mask,flat,{paths:[{points:[[-350,3.5],[-250,3.5]]}]}).length,0);
 for(let i=0;i<p.length;i++)for(let j=i+1;j<p.length;j++)assert.ok(Math.hypot(p[i].x-p[j].x,p[i].z-p[j].z)>=p[i].radius+p[j].radius+.1-1e-9);
 console.log('CIVITA-WOODLAND-INTERLEAVED-COVERAGE-OK',p.length);
}

// MAYOR-232: material assembly preserves geometry and uses camera-independent planes.
{
 const m=terrainMaterial(THREE,-3);
 const shader={uniforms:{},vertexShader:'#include <common>\n#include <fog_vertex>',fragmentShader:'#include <common>\n#include <color_fragment>\n#include <normal_fragment_maps>'};
 m.onBeforeCompile(shader);
 assert.equal(shader.uniforms.civitaStreetY.value,-3);
 assert.match(shader.fragmentShader,/float civitaRockPlanes\(vec3 p,vec3 n\)/);
 for(const plane of ['p.yz','p.xz','p.xy'])assert.ok(shader.fragmentShader.includes('civitaNoise('+plane+')'));
 assert.ok(shader.fragmentShader.includes('length(fwidth(vCivitaPos))*1.8'));
 assert.ok(shader.fragmentShader.includes('mix(civitaRockPlanes(rockPos*1.8,vCivitaNormal),.5,cliffPixelFade)'));
 assert.ok(shader.fragmentShader.indexOf('float cliffPixelFade')<shader.fragmentShader.indexOf('float cliffFace='),'derivatives precede material branch');
 m.dispose();
 console.log('CIVITA-CLIFF-PLANES-ASSEMBLY-OK (not GLSL compile)');
}

// MAYOR-234: shader assembly guard, not actual GLSL compilation.
{
 const m=terrainMaterial(THREE,-3);
 const shader={uniforms:{},vertexShader:'#include <common>\n#include <fog_vertex>',fragmentShader:'#include <common>\n#include <color_fragment>\n#include <normal_fragment_maps>'};
 m.onBeforeCompile(shader);
 for(const marker of ['vec4 civitaNoiseGradient(vec3 p)','vec3 cliffP=vec3(vCivitaPos.x,h,vCivitaPos.z)','civitaNoiseGradient(cliffP*.48*rStretch).xyz*rStretch','civitaNoiseGradient(cliffP*1.35).xyz','fineGradient*.09*normalFineFade','mix(.9+grain*.2,1.0,steep)'])assert.ok(shader.fragmentShader.includes(marker),marker);
 assert.ok(shader.fragmentShader.indexOf('float normalFineFade=')<shader.fragmentShader.indexOf('vec3 fineGradient='));
 assert.ok(!shader.fragmentShader.includes('vec2 detailP=vCivitaPos.xz*1.25'));
 m.dispose();
 console.log('CIVITA-CLIFF-3D-RELIEF-ASSEMBLY-OK');
}

// MAYOR-237: source-builder village buffer is not a surveyed paving polygon.
{
 const material=terrainMaterial(THREE,-3),s={uniforms:{},vertexShader:'#include <common>\n#include <fog_vertex>',fragmentShader:'#include <common>\n#include <color_fragment>\n#include <normal_fragment_maps>'};
 material.onBeforeCompile(s);const f=s.fragmentShader;
 const i=f.indexOf('float unknownCourt=paved*village;');
 assert.ok(i>=0&&f.indexOf('paved*=1.0-village;',i)>i);
 assert.ok(f.indexOf('diffuseColor.rgb=mix(diffuseColor.rgb,unknownGround,unknownCourt);',i)>i);
 assert.ok(f.indexOf('paved>.001',i)>i,'unknown ground suppression must precede cobble branch');
 assert.ok(f.lastIndexOf('#ifdef USE_MAP',i)>f.lastIndexOf('#endif',i),'missing source map cannot classify unknown ground');
 material.dispose(); console.log('CIVITA-UNCLASSIFIED-COURT-SURFACE-ASSEMBLY-OK (not GLSL compile)');
}

 // MAYOR-243: optional layer replacements are transactional; a failed wall/tree,
 // furnishing, garden or public-realm build cannot erase the last visible layer.
 {
 const root=new THREE.Group(),existing=new THREE.Group(),shared=new THREE.MeshBasicMaterial();
 root.add(existing);existing.add(new THREE.Mesh(new THREE.BoxGeometry(1,1,1),shared));
 const build=staging=>{const layer=new THREE.Group();staging.add(layer);layer.add(new THREE.Mesh(new THREE.BoxGeometry(1,1,1),shared));return {layer,counts:{trees:1}};};
 for(const phase of ['throw','validate','prepare','empty']){
  let freed=0,sharedDisposed=0;const onShared=()=>sharedDisposed++;shared.addEventListener('dispose',onShared);
  assert.throws(()=>stageSurveyLayer(THREE,root,staging=>{
   const next=build(staging);next.layer.children[0].geometry.addEventListener('dispose',()=>freed++);
   if(phase==='throw')throw Error('injected failure');
   if(phase==='empty')return null;
   return next;
  },()=>phase!=='validate',()=>{if(phase==='prepare')throw Error('prepare failed');}));
  assert.equal(root.children.length,1);assert.equal(root.children[0],existing);assert.equal(freed,1);assert.equal(sharedDisposed,0);
  shared.removeEventListener('dispose',onShared);
 }
 const next=stageSurveyLayer(THREE,root,build,n=>n.counts.trees>0);
 assert.equal(root.children.length,2);assert.equal(existing.parent,root);assert.equal(next.layer.parent,root);
 root.remove(existing);assert.equal(root.children.length,1);
 console.log('CIVITA-OPTIONAL-LAYER-RETENTION-OK');
 }

// MAYOR-244: shared buffers/materials may belong to another live district.
{
 const scene=new THREE.Group(),root=new THREE.Group(),other=new THREE.Group();scene.add(root,other);
 const geometry=new THREE.BoxGeometry(1,1,1),material=new THREE.MeshBasicMaterial();
 other.add(new THREE.Mesh(geometry,material));
 let gd=0,md=0,owned=0;
 geometry.addEventListener('dispose',()=>gd++);material.addEventListener('dispose',()=>md++);
 assert.throws(()=>stageSurveyLayer(THREE,root,staging=>{
  const layer=new THREE.Group();staging.add(layer);layer.add(new THREE.Mesh(geometry,material));
  const unique=new THREE.BoxGeometry(2,2,2);unique.addEventListener('dispose',()=>owned++);
  layer.add(new THREE.Mesh(unique,material));throw Error('shared-resource failure');
 }),/shared-resource failure/);
 assert.equal(gd,0);assert.equal(md,0);assert.equal(owned,1);assert.equal(other.children[0].geometry,geometry);assert.equal(root.children.length,0);
 console.log('CIVITA-OPTIONAL-LAYER-SHARED-RESOURCE-OK');
}

// MAYOR-275: source-gated woodland finish and derivative-safe distance filtering.
// This verifies actual shader injection and the intended bounded fade, not GPU compilation.
{
 const f=shader.fragmentShader;
 const footprint=f.indexOf('float canopyFootprint=length(fwidth(canopyXZ));');
 const branch=f.indexOf('if(woodland>.001&&woodlandFaceSupport>.001)');
 assert.ok(footprint>=0&&branch>footprint);
 assert.ok(f.includes('float canopyFine=1.0-smoothstep(.24,1.15,canopyFootprint)'));
 assert.ok(f.includes('float canopyMedium=1.0-smoothstep(1.0,3.8,canopyFootprint)'));
 assert.ok(f.includes('forestCover*=1.0-.30*canopyGap*canopyMedium'));
 assert.ok(f.includes('woodland*woodlandFaceSupport*(.58+.28*clumps)'));
 const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
 for(const [a,b] of [[.24,1.15],[1,3.8]]){let prev=1;for(let i=0;i<=500;i++){const w=1-smooth(a,b,i/100);assert.ok(w>=0&&w<=prev+1e-12);prev=w;}assert.equal(prev,0);}
 console.log('CIVITA-WOODLAND-CANOPY-FINISH-OK');
}

// MAYOR-280: connected geometry on admitted cells, not new plant locations.
{
 const {woodlandCoverDepths,woodlandCoverRelief,woodlandCoverBlocks,woodlandCoverNormals}=await import('../web/civita-continuous-woodland.mjs');
 const ring=[[0,0],[0,.5],[0,1],[.5,1],[1,1],[1,.5],[1,0],[.5,0],[.5,.5]];
 const cells=[];
 for(let i=0;i<9;i++)for(let j=0;j<9;j++)cells.push({i,j,x:i*2,z:j*2,samples:ring.map(([a,b])=>({x:i*2+a*2,z:j*2+b*2,y:-10+.1*(i*2+a*2),w:1}))});
 const plan={cells},depths=woodlandCoverDepths(plan);assert.equal(depths.get('4,4'),4);assert.equal(depths.get('0,4'),0);
 const blocks=woodlandCoverBlocks(plan),positions=[...blocks.values()].flatMap(b=>b.positions);assert.equal(positions.length,cells.length*8*9);
 const shared=new Map();let max=0;
 for(let k=0;k<positions.length;k+=3){const [x,y,z]=positions.slice(k,k+3),h=y-(-10+.1*x);assert.ok(h>=.035-1e-8&&h<=1.15+1e-8);assert.ok(x>=0&&x<=18&&z>=0&&z<=18);max=Math.max(max,h);
  const id=x+','+z;if(shared.has(id))assert.ok(Math.abs(shared.get(id)-y)<1e-8);shared.set(id,y);if(x===0||z===0||x===18||z===18)assert.ok(Math.abs(h-.035)<1e-8);
 }
 assert.ok(max>.70);const normals=woodlandCoverNormals(blocks);assert.ok([...normals.values()].every(n=>n.every(Number.isFinite)));
 const hole={cells:cells.filter(c=>c.i!==4||c.j!==4)},hd=woodlandCoverDepths(hole);assert.equal(hd.get('3,4'),0);assert.equal(hd.has('4,4'),false);
 for(const b of woodlandCoverBlocks(hole).values())for(let k=0;k<b.positions.length;k+=3){const [x,y,z]=b.positions.slice(k,k+3);if((x===8||x===10)&&z>=8&&z<=10||(z===8||z===10)&&x>=8&&x<=10)assert.ok(Math.abs(y-(-10+.1*x)-.035)<1e-8);}
 assert.ok(woodlandCoverRelief(3,5,3)>woodlandCoverRelief(3,5,0));
 console.log('CIVITA-CONNECTED-WOODLAND-RELIEF-OK',{cells:cells.length,maxRelief:max,triangles:positions.length/9});
}

// MAYOR-287: source-root courtyard groundcover study; not a measured planting mask.
{
 const {planCourtRootCover,courtRootCoverVertices}=await import('../web/civita-continuous-woodland.mjs');
 const extent=[-30,-80,30,-20],data={volumes:[{ring:[[20,-60],[22,-60],[22,-58],[20,-58]]}],trees_measured:[[0,-50,0]],trees_scattered:[],paths:[],boundary_walls:[]},walks={routes:[{points:[[-20,-40,1],[20,-40,1]]}],hubs:[{kind:'square',x:20,z:-40,clearance:4}]};
 const plan=planCourtRootCover(extent,()=>1,()=>0,data,walks);
 assert.ok(plan.areaM2>0);assert.equal(plan.areaM2,plan.cells.length);assert.equal(plan.diagnostics.considered,plan.cells.length+Object.values(plan.diagnostics.rejected).reduce((a,b)=>a+b,0));assert.equal(plan.diagnostics.byRoot[0].accepted,plan.cells.length);assert.deepEqual(plan.rootIndices,[0]);
 assert.ok(plan.cells.every(c=>Math.hypot(c.x+.5,c.z+.5+50)>=Math.SQRT1_2+.55));
 assert.equal(courtRootCoverVertices(plan.cells).length,72*plan.cells.length);
 const weak=planCourtRootCover(extent,()=>.91,()=>0,data,walks);assert.equal(weak.areaM2,0);assert.ok(weak.diagnostics.rejected.colour>0);
 assert.equal(planCourtRootCover(extent,()=>1,()=>NaN,data,walks).areaM2,0);
 assert.equal(planCourtRootCover(extent,()=>1,()=>0,data,walks,plan.cells).areaM2,0);
 assert.ok(planCourtRootCover(extent,()=>1,()=>0,{...data,boundary_walls:[[[0,-55],[0,-45]]]},walks).areaM2<plan.areaM2);
 console.log('CIVITA-COURT-ROOT-COVER-OK',JSON.stringify({fixtureCells:plan.cells.length}));
}


// MAYOR-291: inspect injected shader contract; actual compilation is browser QA.
{
 const src=shader.fragmentShader;
 assert.ok(src.includes('mix(smoothUp,faceUp,faceDetail*.85)'));
 assert.ok(src.includes('faceUpN,faceDetailN*.85'));
 assert.ok(src.includes('float leafy=0.0;'));
 assert.ok(src.includes('smoothstep(.26,.70,faceUp)'));
 assert.ok(src.includes('base=vec3(.28,.25,.20);'));
 assert.ok(src.includes('float paved=0.0;'));
 for(const needle of ['leafy=smoothstep(.012,.055','paved=(1.0-steep)']){
  const i=src.indexOf(needle);
  assert.ok(i>=0&&src.lastIndexOf('#ifdef USE_MAP',i)>src.lastIndexOf('#endif',i));
 }
 // Exact near/far and degenerate-face blend bounds, independent of camera rotation.
 const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
 const classify=(u,f,p)=>smooth(.1,.32,1-(u+(f-u)*(1-smooth(.35,1.4,p))*.85));
 assert.equal(classify(1,1,.1),0);
 assert.equal(classify(1,0,.1),1);
 assert.equal(classify(1,0,2),0);
 assert.equal(classify(0,0,2),1);
 console.log('CIVITA-FACE-MATERIAL-CONTRACT-OK');
}

// MAYOR-294: street-tour grade and endpoint fixtures run inside the existing city data gate.
await import('./civita_street_tour_probe.mjs');


// MAYOR-300: bounded recovery of mandatory source assets; never manufacture survey data.
{
 const {readSurveyAsset,validateCivitaDbt,decodeDem}=await import('../web/civita-measured-terrain.js');
 const url=new URL('https://example.invalid/survey'),opts={timeoutSignal:()=>undefined};
 const ok=value=>({ok:true,json:async()=>value,arrayBuffer:async()=>value});
 const fixture={source:{license:'CC-BY-4.0',provider:'Regione Lazio'},dem:{inner:{cols:2,rows:2,step:2,extent:[0,0,2,2]},outer:{cols:2,rows:2,step:10,extent:[0,0,10,10]}},volumes:[{}]};
 let calls=[],retries=[];
 const run=(kind,sequence)=>readSurveyAsset(url,kind,{...opts,onRetry:r=>retries.push(r),fetcher:async(u,options)=>{assert.equal(u,url);calls.push(options.cache);const item=sequence.shift();if(item instanceof Error)throw item;return item;}});
 const reset=()=>{calls=[];retries=[];};
 assert.equal(validateCivitaDbt(await run('json',[ok(fixture)])),fixture);assert.deepEqual(calls,['default']);
 reset();assert.equal(await run('json',[new TypeError('network'),ok(fixture)]),fixture);assert.deepEqual(calls,['default','reload']);assert.deepEqual(retries,['transport']);
 reset();const raw=new Uint16Array([1,2,3,4]).buffer;assert.equal(await run('arrayBuffer',[{ok:false,status:503},ok(raw)]),raw);assert.equal(decodeDem(raw,fixture.dem.inner,{scale:1,offset:0}).heights[3],4);assert.deepEqual(retries,['HTTP 503']);
 reset();assert.equal(await run('arrayBuffer',[{ok:true,arrayBuffer:async()=>{throw new TypeError('broken body');}},ok(raw)]),raw);assert.deepEqual(retries,['body transport']);
 reset();await assert.rejects(run('json',[{ok:false,status:404},ok(fixture)]),/HTTP 404/);assert.equal(calls.length,1);
 reset();await assert.rejects(run('json',[{ok:true,json:async()=>{throw new SyntaxError('bad json');}},ok(fixture)]),SyntaxError);assert.equal(calls.length,1);
 reset();await assert.rejects(run('json',[{ok:false,status:429},{ok:false,status:502},ok(fixture)]),/two attempts/);assert.equal(calls.length,2);
 reset();assert.throws(()=>validateCivitaDbt({}),/provenance/);assert.throws(()=>decodeDem(new Uint16Array(2).buffer,fixture.dem.inner,{scale:1,offset:0}),/size/);
 reset();const timed=new Error('timeout');timed.name='TimeoutError';assert.equal(await run('json',[timed,ok(fixture)]),fixture);assert.deepEqual(retries,['timeout']);
 console.log('CIVITA-MANDATORY-SURVEY-RECOVERY-OK');
}


// MAYOR-303: exact source metadata + invalid grid and encoding cases.
{
 const {validateDemGrid,validateCivitaDbt,decodeDem}=await import('../web/civita-measured-terrain.js');
 const data=JSON.parse(readFileSync(new URL('../web/data/civita-dbt.json',import.meta.url),'utf8'));
 assert.equal(validateCivitaDbt(data),data);
 for(const g of [data.dem.inner,data.dem.outer]){
  assert.equal(validateDemGrid(g),g);
  const file=readFileSync(new URL('../web/data/'+g.file,import.meta.url));
  const decoded=decodeDem(file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength),g,data.dem.encoding);
  assert.equal(decoded.heights.length,g.cols*g.rows);
  assert.ok(decoded.heights.every(Number.isFinite));
 }
 const grid={cols:2,rows:2,step:2,extent:[0,0,2,2]},raw=new Uint16Array([0,100,200,300]).buffer;
 assert.deepEqual([...decodeDem(raw,grid,{scale:100,offset:-250}).heights],[-250,-249,-248,-247]);
 for(const invalid of [{...grid,cols:2.5},{...grid,step:Infinity},{...grid,extent:[0,0,3,2]},{...grid,extent:[0,0,2,NaN]},{...grid,cols:2001,rows:2001}]){
  assert.throws(()=>validateDemGrid(invalid),/Invalid DEM/);
 }
 for(const invalid of [{scale:0,offset:0},{scale:Infinity,offset:0},{scale:100,offset:NaN},{scale:-1,offset:0}]){
  assert.throws(()=>decodeDem(raw,grid,invalid),/Invalid DEM encoding/);
 }
 assert.throws(()=>decodeDem(raw,grid,{scale:1e-100,offset:0}),/Non-finite DEM height/);
 console.log('CIVITA-DEM-VALIDATION-OK');
}

// MAYOR-303: continuous terrain lighting, unchanged geometry and source support.
assert.ok(shader.fragmentShader.includes('normalize(vCivitaNormal)'));
assert.ok(shader.fragmentShader.includes('smoothstep(.26,.70,faceUp)'));
assert.ok(!shader.fragmentShader.includes('mix(normal,geometricViewNormal'));

// MAYOR-304: conservative material floor, not a planting or terrain change.
{
 const {terrainMineralBlend}=await import('../web/civita-measured-terrain.js');
 assert.equal(terrainMineralBlend(0,1,1),0);
 for(const u of [0,.5,1])assert.equal(terrainMineralBlend(0,u,.26),1);
 assert.equal(terrainMineralBlend(0,1,.52),0);
 assert.equal(terrainMineralBlend(0,1,.39),.5);
 assert.equal(terrainMineralBlend(.8,1,1),.8);
 assert.equal(terrainMineralBlend(0,1,NaN),1);
 for(let i=0;i<=20;i++)for(let j=0;j<=20;j++){
  const w=terrainMineralBlend(i/20,1,j/20);assert.ok(w>=i/20&&w<=1);
 }
 const f=shader.fragmentShader;
 assert.ok(f.includes('1.0-smoothstep(.26,.52,faceUp)'));
 assert.ok(f.includes('diffuseColor.rgb=mix(base,rock,mineralBlend)'));
 assert.ok(f.includes('smoothstep(.26,.70,faceUp)'));
 assert.ok(f.includes('woodland*woodlandFaceSupport*(.58+.28*clumps)*(1.0-mineralBlend)'));
 assert.ok(!f.includes('float scrub='));
 console.log('CIVITA-CONSERVATIVE-MINERAL-FLOOR-OK');
}

 // MAYOR-306: the context is bounded to the existing mapped garden, not new cover.
{
 const {POET_GARDEN_WGS84,POET_GARDEN_OFFSET,poetGardenMineralContext}=await import('../web/civita-measured-terrain.js');
 const source=JSON.parse(readFileSync(new URL('../web/data/civita-gardens.json',import.meta.url),'utf8'));
 const walks=JSON.parse(readFileSync(new URL('../web/data/civita-walks.json',import.meta.url),'utf8'));
 assert.deepEqual(POET_GARDEN_WGS84,source.feature.coordinates.slice(0,-1));
 assert.equal(source.feature.source_id,'692742596');
 assert.deepEqual(POET_GARDEN_OFFSET,walks.osm_offset);
 const ring=POET_GARDEN_WGS84.map(([lon,lat])=>{const p=geoToCivita(lat,lon);return [p.x+POET_GARDEN_OFFSET[0],p.z+POET_GARDEN_OFFSET[1]];});
 const centre=ring.reduce((c,p)=>[c[0]+p[0]/4,c[1]+p[1]/4],[0,0]);
 assert.equal(poetGardenMineralContext(...centre),1);
 for(let i=0;i<4;i++){
  const a=ring[i],b=ring[(i+1)%4],m=[(a[0]+b[0])/2,(a[1]+b[1])/2];
  assert.ok(poetGardenMineralContext(...a)<1e-9);
  assert.ok(poetGardenMineralContext(...m)<1e-9);
  assert.equal(poetGardenMineralContext(2*m[0]-centre[0],2*m[1]-centre[1]),0);
  const near=[m[0]+(centre[0]-m[0])*.05,m[1]+(centre[1]-m[1])*.05];
  assert.ok(poetGardenMineralContext(...near)>0&&poetGardenMineralContext(...near)<1);
 }
 assert.equal(poetGardenMineralContext(0,0),0);
 assert.equal(poetGardenMineralContext(NaN,0),0);
 const f=shader.fragmentShader;
 assert.ok(f.includes('float civitaPoetContext(vec2 p)'));
 assert.ok(f.includes('civitaPoetContext(vCivitaPos.xz)'));
 assert.ok(f.includes('diffuseColor.rgb=mix(base,rock,mineralBlend)'));
 assert.ok(f.includes('rock=mix(rock,poetMineral,poetContext*.68*(1.0-poetGreenSupport))'));
 console.log('CIVITA-POET-GARDEN-MINERAL-CONTEXT-OK');
}

await import('./civita_aerial_court_probe.mjs');

// MAYOR-318: exercise slope geometry and shared normals in the city gate.
await import('./civita_slope_woodland_probe.mjs');

// MAYOR-325: garden finish is limited to the registered polygon and steep surfaces.
{
 const {POET_GARDEN_WGS84,POET_GARDEN_OFFSET,poetGardenSlopeFinish}=await import('../web/civita-measured-terrain.js');
 const r=POET_GARDEN_WGS84.map(([lon,lat])=>{const p=geoToCivita(lat,lon);return [p.x+POET_GARDEN_OFFSET[0],p.z+POET_GARDEN_OFFSET[1]];});
 const center=r.reduce((s,p)=>[s[0]+p[0]/r.length,s[1]+p[1]/r.length],[0,0]);
 assert.equal(poetGardenSlopeFinish(...center,1),0);assert.ok(Math.abs(poetGardenSlopeFinish(...center,0)-.85)<1e-9);
 assert.ok(poetGardenSlopeFinish(...center,.75)>.4&&poetGardenSlopeFinish(...center,.75)<.85);
 assert.equal(poetGardenSlopeFinish(...center,.95),0);
 for(let i=1;i<=100;i++)assert.ok(poetGardenSlopeFinish(...center,i/100)<=poetGardenSlopeFinish(...center,(i-1)/100)+1e-10);
 assert.equal(poetGardenSlopeFinish(0,0,0),0);assert.equal(poetGardenSlopeFinish(...center,NaN),0);
 for(const p of r)assert.ok(poetGardenSlopeFinish(...p,0)<1e-9);
 const material=terrainMaterial(THREE,-3),s={uniforms:{},vertexShader:'#include <common>\n#include <fog_vertex>',fragmentShader:'#include <common>\n#include <color_fragment>\n#include <normal_fragment_maps>'};material.onBeforeCompile(s);
 assert.ok(s.fragmentShader.includes('float poetFinish=civitaPoetContext(vCivitaPos.xz)*.85*smoothstep(.08,.38,1.0-abs(normalize(vCivitaNormal).y))'));
 assert.ok(s.fragmentShader.includes('diffuseColor.rgb=mix(diffuseColor.rgb,poetContinuousSoil,poetFinish*(1.0-poetGreenSupport))'));material.dispose();
 console.log('CIVITA-GARDEN-CONTINUOUS-FINISH-OK');
}

await import('./civita_scarp_continuity_probe.mjs');

 // MAYOR-339: source-neutral mapped garden finish, independent of triangle slope at flat ground.
 {
  const {POET_GARDEN_WGS84,POET_GARDEN_OFFSET,poetGardenSourceFinish,poetGardenSlopeFinish}=await import('../web/civita-measured-terrain.js');
  const ring=POET_GARDEN_WGS84.map(([lon,lat])=>{const p=geoToCivita(lat,lon);return [p.x+POET_GARDEN_OFFSET[0],p.z+POET_GARDEN_OFFSET[1]];});
  const c=ring.reduce((a,p)=>[a[0]+p[0]/ring.length,a[1]+p[1]/ring.length],[0,0]);
  assert.ok(Math.abs(poetGardenSourceFinish(...c,1,0)-.65)<1e-9);
  assert.equal(poetGardenSourceFinish(...c,1,1),0);
  for(let i=0;i<=20;i++){const up=i/20;assert.equal(poetGardenSourceFinish(...c,up,1),poetGardenSlopeFinish(...c,up));assert.ok(poetGardenSourceFinish(...c,up,0)>=poetGardenSlopeFinish(...c,up));}
  for(const p of ring)assert.ok(poetGardenSourceFinish(...p,.5,0)<1e-9);
  assert.equal(poetGardenSourceFinish(0,0,.5,0),0);
  assert.equal(poetGardenSourceFinish(...c,NaN,0),0);
  const material=terrainMaterial(THREE,-3),s={uniforms:{},vertexShader:'#include <common>\n#include <fog_vertex>',fragmentShader:'#include <common>\n#include <color_fragment>\n#include <normal_fragment_maps>'};material.onBeforeCompile(s);
  assert.ok(s.fragmentShader.includes('poetFinish=max(poetFinish,civitaPoetContext(vCivitaPos.xz)*.65*(1.0-poetDrapeGreen))'));
  material.dispose();
  console.log('CIVITA-GARDEN-SOURCE-NEUTRAL-FINISH-OK');
 }

// MAYOR-342: residual inner woodland is additive and source/terrain screened.
{
 const {planContinuousWoodland}=await import('../web/civita-continuous-woodland.mjs');
 const extent=[-240,-100,-120,-40],d={volumes:[{base_y:30,ring:[[-202,-82],[-198,-82],[-198,-78],[-202,-78]]}],trees_measured:[[-180,-80,10]]},w={routes:[{points:[[-170,-100,6],[-170,-40,6]]}]};
 const flat=()=>0,green=()=>1;
 const old=planContinuousWoodland(extent,green,flat,d,w,{includeResidual:false}),n=planContinuousWoodland(extent,green,flat,d,w);
 assert.ok(n.diagnostics.residualM2>0);assert.equal(n.areaM2,old.areaM2+n.diagnostics.residualM2);
 const keys=new Set(n.cells.map(c=>c.i+','+c.j));assert.equal(keys.size,n.cells.length);for(const c of old.cells)assert.ok(keys.has(c.i+','+c.j));
 const r=n.diagnostics;assert.equal(r.residualM2,r.residualCells*4);assert.equal(Object.values(r.residualBySector).reduce((s,v)=>s+v,0),r.residualM2);
 assert.equal(r.residualConsidered,r.residualCells+r.residualSourceRejected+r.residualStructureRejected+r.residualRouteRejected+r.residualRootRejected+r.residualHeightRejected+r.residualSlopeRejected);
 for(const c of n.cells.filter(c=>c.residualExtension)){const x=c.x+1,z=c.z+1;assert.ok(Math.abs(x+170)>=6+Math.SQRT2-1e-8);assert.ok(Math.hypot(x+180,z+80)>=.55+Math.SQRT2-1e-8);assert.ok(c.samples.every(v=>v.w>=.92&&v.y<=18));}
 assert.equal(planContinuousWoodland(extent,()=>.91,flat,d,w).diagnostics.residualM2,0);assert.equal(planContinuousWoodland(extent,green,()=>29,d,w).areaM2,0);
 console.log('CIVITA-INNER-RESIDUAL-OK',{syntheticAreaM2:r.residualM2,retainedAreaM2:old.areaM2});
}

// MAYOR-343: no new footprint; continuous low canopy relief and cover-only material.
{
 const {woodlandCoverNoise,woodlandCoverRelief,woodlandCoverTint,woodlandCoverBlocks,woodlandCoverMaterial}=await import('../web/civita-continuous-woodland.mjs');
 for(let i=-20;i<=20;i++)for(let j=-20;j<=20;j++){
  const x=i*.31,z=j*.47;
  const a=woodlandCoverNoise(x,z),b=woodlandCoverNoise(x+.00001,z);
  assert.ok(a>=0&&a<=1&&Math.abs(a-b)<.0001);
  const h=woodlandCoverRelief(x,z,3);assert.ok(h>=.52&&h<=1.15);
  assert.ok(woodlandCoverRelief(x,z,3)>woodlandCoverRelief(x,z,0));
  assert.ok(woodlandCoverTint(x,z,3).every(v=>v>=.90&&v<=1));
 }
 const ring=[[0,0],[0,.5],[0,1],[.5,1],[1,1],[1,.5],[1,0],[.5,0],[.5,.5]],cells=[];
 for(let i=0;i<10;i++)for(let j=0;j<10;j++){if(i===4&&j===4)continue;const x=i*2+40,z=j*2;cells.push({i,j,x,z,samples:ring.map(([a,b])=>({x:x+a*2,z:z+b*2,y:-20+.1*(x+a*2),w:1}))});}
 const blocks=woodlandCoverBlocks({cells}),nodes=new Map();let triangles=0;
 for(const {positions,colors} of blocks.values()){triangles+=positions.length/9;assert.equal(colors.length,positions.length);for(let k=0;k<positions.length;k+=3){const [x,y,z]=positions.slice(k,k+3),key=x+','+z,vals=[y,...colors.slice(k,k+3)];if(nodes.has(key))assert.deepEqual(vals,nodes.get(key));else nodes.set(key,vals);if(x===40||z===0||x===60||z===20){assert.ok(Math.abs(y-(-20+.1*x+.035))<1e-8);assert.deepEqual(vals.slice(1),[1,1,1]);}}}
 assert.equal(triangles,cells.length*8);
 // Mock only the material interface; actual WebGL compile is a separate gate.
 const base={userData:{woodlandCoverTint:true},vertexColors:false,clone(){return {...this}},customProgramCacheKey(){return 'terrain'},onBeforeCompile(s){s.fragmentShader=s.fragmentShader.replace('#include <color_fragment>','SOURCE_CLASSIFICATION');}};
 const cover=woodlandCoverMaterial({},null,base),shader={vertexShader:'#include <common>\n#include <begin_vertex>',fragmentShader:'#include <common>\n#include <color_fragment>\n#include <roughnessmap_fragment>'};
 assert.notEqual(cover,base);assert.equal(woodlandCoverMaterial({},null,{...base,userData:{}}).userData.woodlandCoverTint,undefined);cover.onBeforeCompile(shader);assert.ok(shader.vertexShader.includes('vWoodlandTint=woodlandTint'));assert.ok(shader.fragmentShader.indexOf('SOURCE_CLASSIFICATION')<shader.fragmentShader.indexOf('diffuseColor.rgb *= vWoodlandTint'));assert.ok(cover.customProgramCacheKey().includes('343'));assert.equal(base.customProgramCacheKey(),'terrain');
 console.log('CIVITA-WOODLAND-COVER-FINISH-OK',{syntheticCells:cells.length,triangles});
}


 // MAYOR-344: actual vertex sampling, reject unsupported added geometry and preserve footprint.
 {
  const {woodlandLobes,woodlandUnderstoryVertex}=await import('../web/civita-measured-terrain.js');
  const p={x:30,z:40,radius:3.4,tone:.2},height=(x,z)=>.12*x-.08*z,weight=()=>.95;
  const lobes=woodlandLobes(p,height);assert.equal(lobes.length,2);
  for(const l of lobes)for(const v of [[0,1,0],[1,0,0],[0,0,-1],[0,-1,0],[.6,0,.8]]){
   const q=woodlandUnderstoryVertex(p,l,v,height,weight);assert.ok(q&&q.every(Number.isFinite));assert.ok(Math.hypot(q[0]-p.x,q[2]-p.z)<=p.radius+1e-6);
   assert.ok(Math.abs(q[1]-height(q[0],q[2])-(l.y-l.ground)-v[1]*l.sy)<1e-8);
   assert.equal(woodlandUnderstoryVertex(p,l,v,height,()=>.84),null);
   assert.equal(woodlandUnderstoryVertex(p,l,v,()=>NaN,weight),null);
   assert.equal(woodlandUnderstoryVertex(p,l,v,()=>l.ground+3,weight),null);
  }
  assert.equal(woodlandUnderstoryVertex(p,lobes[0],[2,0,0],height,weight),null);
  console.log('CIVITA-UNDERSTORY-SOURCE-VERTEX-OK');
 }

 // MAYOR-345: continuous neutral-only garden surface and moderate-face relief.
 {
  const {POET_GARDEN_WGS84,POET_GARDEN_OFFSET,poetGardenNeutralFinish,poetGardenReliefWeight}=await import('../web/civita-measured-terrain.js');
  const {geoToCivita}=await import('../web/civita-geo.mjs');
  const ring=POET_GARDEN_WGS84.map(([lon,lat])=>{const p=geoToCivita(lat,lon);return [p.x+POET_GARDEN_OFFSET[0],p.z+POET_GARDEN_OFFSET[1]];});
  const c=ring.reduce((a,p)=>[a[0]+p[0]/4,a[1]+p[1]/4],[0,0]);
  assert.equal(poetGardenNeutralFinish(...c,0),1);
  assert.equal(poetGardenNeutralFinish(...c,1),0);
  assert.equal(poetGardenNeutralFinish(...c,0,false),0);
  assert.equal(poetGardenNeutralFinish(...c,NaN),0);
  assert.equal(poetGardenNeutralFinish(...c,.5),.5);
  assert.equal(poetGardenNeutralFinish(0,0,0),0);
  for(const p of ring)assert.ok(poetGardenNeutralFinish(...p,0)<1e-9);
  assert.equal(poetGardenReliefWeight(...c,.8,.52),0);
  assert.ok(Math.abs(poetGardenReliefWeight(...c,.8,.61)-.5)<1e-9);
  assert.ok(Math.abs(poetGardenReliefWeight(...c,.8,.7)-1)<1e-9);
  assert.equal(poetGardenReliefWeight(0,0,.8,.8),0);
  assert.equal(poetGardenReliefWeight(...c,NaN,.8),0);
  console.log('CIVITA-GARDEN-NEUTRAL-RELIEF-OK');
 }

// MAYOR-346: half-grid infill must never displace an existing patch or admit
// no-data, weak source pixels, routes, building footprints or rejected geometry.
{
 const {planCoreGapWoodland,MAX_CORE_GAP_PATCHES}=await import('../web/civita-slope-woodland.mjs');
 const extent=[-20,-20,20,20],data={volumes:[{id:'fixture',base_y:20,ring:[[-2,-2],[2,-2],[2,2],[-2,2]]}]},walks={routes:[{points:[[-20,0,3],[20,0,3]]}]};
 const baseline=[{x:10.5,z:10.5,radius:2.8}],yes=()=>1,flat=()=>0,d={};
 const p=planCoreGapWoodland(extent,yes,flat,data,walks,baseline,d);
 assert.ok(p.length>0&&p.length<=MAX_CORE_GAP_PATCHES);
 assert.equal(d.accepted,p.length);assert.equal(Object.values(d.byRadius).reduce((a,b)=>a+b,0),p.length);
 assert.deepEqual(p,planCoreGapWoodland(extent,yes,flat,data,walks,baseline,{}));
 for(const q of p){assert.ok(q.radius<=1.8);assert.ok(Math.abs(q.x/3-Math.floor(q.x/3)-.5)<1e-9);assert.ok(Math.abs(q.z/3-Math.floor(q.z/3)-.5)<1e-9);assert.ok(Math.abs(q.z)>=q.radius+3);assert.ok(Math.hypot(q.x-baseline[0].x,q.z-baseline[0].z)>=q.radius+baseline[0].radius+.1);}
 assert.equal(planCoreGapWoodland(extent,()=>.91,flat,data,walks,baseline,{}).length,0);
 assert.equal(planCoreGapWoodland(extent,()=>NaN,flat,data,walks,baseline,{}).length,0);
 assert.equal(planCoreGapWoodland(extent,yes,flat,data,walks,baseline,{},()=>false).length,0);
 assert.equal(planCoreGapWoodland(extent,yes,flat,data,{routes:[]},baseline,{}).length,0);
 console.log('CIVITA-CORE-GAP-SOURCE-AND-ROUTE-OK',p.length);
}

// MAYOR-346: nested indexed/non-indexed mesh and instanced fallback census.
{
 const {woodlandMeshCensus}=await import('../web/civita-measured-terrain.js');
 const mesh=(n,count,index)=>({isMesh:true,isInstancedMesh:count!==null,count,geometry:{attributes:{position:{count:n}},index:index===null?null:{count:index}}});
 const group={traverse:fn=>[{isMesh:false},mesh(240,null,null),mesh(12,null,6),mesh(60,3,null),mesh(60,0,null)].forEach(fn)};
 assert.deepEqual(woodlandMeshCensus(group),{meshes:4,instancedLobes:3,detailedTriangles:82,retainedTriangles:60,triangles:142});
 assert.deepEqual(woodlandMeshCensus(null),{meshes:0,instancedLobes:0,detailedTriangles:0,retainedTriangles:0,triangles:0});
 console.log('CIVITA-ACTUAL-UNDERSTORY-CENSUS-OK');
}

// MAYOR-347: fine slope detail must keep the admitted envelope and fall back
// atomically to the old silhouette if an added vertex has no source support.
{
 const {supportedSlopeDetail,hasRegisteredSlopeRoutes,planCoreGapWoodland}=await import('../web/civita-slope-woodland.mjs');
 const l={x:10,z:10,y:1,ground:0,yaw:0,sx:1,sy:1,sz:1};
 const patch={x:10,z:10,radius:2,tone:.5,maxY:10,lobes:[l]};
 const coarse=[[0,1,0],[1,0,0],[0,0,1]],fine=[...coarse,[0,1,0],[.6,0,.8],[0,0,1]];
 const h=(x,z)=>.1*(x-10),good=()=>1;
 const a=supportedSlopeDetail(patch,coarse,fine,h,good);
 assert.equal(a.detailed,true);assert.equal(a.verts.length,18);assert.equal(a.normals.length,a.verts.length);assert.equal(a.colors.length,a.verts.length);assert.ok(a.colors[1]>a.colors[4]);
 for(let i=0;i<a.verts.length;i+=3)assert.ok(Math.hypot(a.verts[i]-10,a.verts[i+2]-10)<=2);
 const b=supportedSlopeDetail(patch,coarse,fine,h,(x,z)=>Math.abs(x-10.6)<.01&&Math.abs(z-10.8)<.01?0:1);
 assert.equal(b.detailed,false);assert.equal(b.verts.length,9);
 assert.equal(supportedSlopeDetail(patch,coarse,fine,h,()=>0),null);
 assert.equal(supportedSlopeDetail({...patch,radius:.1},coarse,fine,h,good),null);
 for(const w of [{routes:[{}]},{routes:[null]},{routes:[{points:[[0,0],[0,0]]}]},{routes:[{points:[[0,0],[NaN,2]]}]}]){
  assert.equal(hasRegisteredSlopeRoutes(w),false);
  assert.equal(planCoreGapWoodland([-20,-20,20,20],good,h,{},w,[patch],{}).length,0);
 }
 assert.equal(hasRegisteredSlopeRoutes({routes:[null,{points:[[0,0],[1,2]]}]}),true);
 console.log('CIVITA-SLOPE-DETAIL-FALLBACK-AND-ROUTE-OK');
}

// MAYOR-352: source-aligned DEM boundary, exact coverage and sampler parity.
{
 const {buildOuterSeamPlan,sampleOuterSeam,stitchedOuterGeometry}=await import('../web/civita-dem-seam.mjs');
 const inner={extent:[0,0,10,10],step:2,cols:6,rows:6,heights:Float32Array.from({length:36},(_,i)=>Math.sin(i)*2)};
 const outer={extent:[-10,-10,20,20],step:10,cols:4,rows:4,heights:Float32Array.from({length:16},(_,i)=>i*.5)};
 const p=buildOuterSeamPlan(inner,outer);assert.ok(p);assert.equal(p.stats.removedCells,1);assert.equal(p.stats.transitionCells,4);assert.equal(p.stats.boundaryVertices,20);assert.equal(p.stats.addedVertices,16);
 assert.equal(buildOuterSeamPlan({...inner,extent:[1,0,11,10]},outer),null);
 assert.ok(Number.isNaN(sampleOuterSeam(outer,p,5,5)));
 for(let j=0;j<6;j++)for(let i=0;i<6;i++){if(i!==0&&j!==0&&i!==5&&j!==5)continue;assert.ok(Math.abs(sampleOuterSeam(outer,p,i*2,j*2)-inner.heights[j*6+i])<1e-6);}
 let area=0;for(let k=0;k<p.indices.length;k+=3){const a=p.indices[k]*3,b=p.indices[k+1]*3,c=p.indices[k+2]*3,v=p.positions;const twice=(v[b+2]-v[a+2])*(v[c]-v[a])-(v[b]-v[a])*(v[c+2]-v[a+2]);assert.ok(twice>0);area+=twice/2;const x=(v[a]+v[b]+v[c])/3,z=(v[a+2]+v[b+2]+v[c+2])/3,y=(v[a+1]+v[b+1]+v[c+1])/3;assert.ok(Math.abs(sampleOuterSeam(outer,p,x,z)-y)<1e-6);}
 assert.equal(area,800);assert.ok(Number.isNaN(sampleOuterSeam(outer,p,21,5)));
 console.log('CIVITA-DEM-SEAM-OK',p.stats);
}

// Actual committed 2014 DBGT files: full boundary and non-overlap, not only a fixture.
{
 const {readFile}=await import('node:fs/promises');
 const {buildOuterSeamPlan,sampleOuterSeam,stitchedOuterGeometry}=await import('../web/civita-dem-seam.mjs');
 const {decodeDem}=await import('../web/civita-measured-terrain.js');
 const file=n=>new URL('../web/data/'+n,import.meta.url);
 const data=JSON.parse(await readFile(file('civita-dbt.json'),'utf8'));
 const get=async k=>{const g=data.dem[k],raw=await readFile(file(g.file));return decodeDem(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength),g,data.dem.encoding);};
 const [inner,outer]=await Promise.all([get('inner'),get('outer')]);const p=buildOuterSeamPlan(inner,outer);assert.ok(p);
 const h=inner.extent;let count=0;for(let j=0;j<inner.rows;j++)for(let i=0;i<inner.cols;i++){if(i!==0&&j!==0&&i!==inner.cols-1&&j!==inner.rows-1)continue;const y=sampleOuterSeam(outer,p,h[0]+i*inner.step,h[1]+j*inner.step);assert.ok(Math.abs(y-inner.heights[j*inner.cols+i])<1e-5);count++;}
 assert.equal(count,900);assert.equal(p.stats.transitionCells,180);assert.equal(p.stats.addedVertices,720);assert.equal(p.stats.overlapRemovedM2,17600);
 assert.ok(Number.isNaN(sampleOuterSeam(outer,p,170,-90)));
 let area=0;const v=p.positions;for(let k=0;k<p.indices.length;k+=3){const a=p.indices[k]*3,b=p.indices[k+1]*3,c=p.indices[k+2]*3;const twice=(v[b+2]-v[a+2])*(v[c]-v[a])-(v[b]-v[a])*(v[c+2]-v[a+2]);assert.ok(twice>0);area+=twice/2;if(k%303===0){const x=(v[a]+v[b]+v[c])/3,z=(v[a+2]+v[b+2]+v[c+2])/3,y=(v[a+1]+v[b+1]+v[c+1])/3;assert.ok(Math.abs(sampleOuterSeam(outer,p,x,z)-y)<1e-5);}}
 assert.equal(area,3786400);console.log('CIVITA-DBGT-ACTUAL-DEM-SEAM-OK',p.stats);
}

 // MAYOR-353: shared area-weighted normals, unchanged source geometry.
 {
  const {buildOuterSeamPlan,stitchedOuterGeometry,blendStitchedBoundaryNormals,sampleRenderedContact}=await import('../web/civita-dem-seam.mjs');
  const {terrainGeometry,decodeDem}=await import('../web/civita-measured-terrain.js');
  const data=JSON.parse(readFileSync(new URL('../web/data/civita-dbt.json',import.meta.url),'utf8'));
  const load=k=>{const g=data.dem[k],buf=readFileSync(new URL('../web/data/'+g.file,import.meta.url));return decodeDem(buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength),g,data.dem.encoding);};
  const inner=load('inner'),outer=load('outer'),p=buildOuterSeamPlan(inner,outer),ig=terrainGeometry(THREE,inner),og=stitchedOuterGeometry(THREE,outer,p);
  const beforeI=ig.attributes.position.array.slice(),beforeO=og.attributes.position.array.slice(),h=inner.extent,idx=new Map(),norm=og.attributes.normal;
  for(let i=0;i<og.attributes.position.count;i++){const x=og.attributes.position.getX(i),z=og.attributes.position.getZ(i);if(x>=h[0]&&x<=h[2]&&z>=h[1]&&z<=h[3]&&(x===h[0]||x===h[2]||z===h[1]||z===h[3]))idx.set(x+','+z,i);}
  const n=ig.attributes.normal;let oldMax=0;
  for(let j=0;j<inner.rows;j++)for(let i=0;i<inner.cols;i++){if(i&&j&&i!==inner.cols-1&&j!==inner.rows-1)continue;const a=j*inner.cols+i,b=idx.get((h[0]+i*inner.step)+','+(h[1]+j*inner.step));oldMax=Math.max(oldMax,Math.hypot(n.getX(a)-norm.getX(b),n.getY(a)-norm.getY(b),n.getZ(a)-norm.getZ(b)));}
  assert.equal(blendStitchedBoundaryNormals(ig,og,inner,p),900);
  for(let j=0;j<inner.rows;j++)for(let i=0;i<inner.cols;i++){if(i&&j&&i!==inner.cols-1&&j!==inner.rows-1)continue;const a=j*inner.cols+i,b=idx.get((h[0]+i*inner.step)+','+(h[1]+j*inner.step));assert.ok(Math.hypot(n.getX(a)-norm.getX(b),n.getY(a)-norm.getY(b),n.getZ(a)-norm.getZ(b))<1e-7);assert.ok(Math.abs(Math.hypot(n.getX(a),n.getY(a),n.getZ(a))-1)<1e-6);}
  assert.deepEqual(ig.attributes.position.array,beforeI);assert.deepEqual(og.attributes.position.array,beforeO);
  assert.equal(sampleRenderedContact({heightAtLocal:()=>8,surfaceHeightAtLocal:()=>3},1,2),3);
  assert.equal(sampleRenderedContact({heightAtLocal:()=>8},1,2),8);
  assert.ok(Number.isNaN(sampleRenderedContact({heightAtLocal:()=>8,surfaceHeightAtLocal:()=>NaN},1,2)));
  console.log('CIVITA-SEAM-NORMAL-CONTACT-OK',{boundary:900,oldMax});
 }

// MAYOR-365: garden material source gate; no source geometry or vegetation changes.
{
 const {poetGardenGreenSupport}=await import('../web/civita-measured-terrain.js');
 assert.equal(poetGardenGreenSupport(.8,.8,1),1);
 assert.equal(poetGardenGreenSupport(.8,.52,1),0);
 assert.equal(poetGardenGreenSupport(.52,.8,1),0);
 assert.equal(poetGardenGreenSupport(.8,.8,0),0);
 assert.equal(poetGardenGreenSupport(.8,.8,1,false),0);
 assert.equal(poetGardenGreenSupport(.8,NaN,1),0);
 assert.ok(Math.abs(poetGardenGreenSupport(.61,.61,1)-.25)<1e-9);
 assert.ok(Math.abs(poetGardenGreenSupport(.8,.8,.35)-.35)<1e-9);
 for(let j=0;j<=100;j++){
  const u=j/100;
  const a=poetGardenGreenSupport(u,.8,.7);
  assert.ok(a>=0&&a<=.7);
  if(j)assert.ok(a>=poetGardenGreenSupport((j-1)/100,.8,.7)-1e-10);
 }
 // Check generated shader contract too, not just the CPU mirror.
 const f=shader.fragmentShader;
 assert.ok(f.includes('float poetGreenSupport=0.0;'));
 assert.ok(/#ifdef USE_MAP\s+poetGreenSupport=poetDrapeGreen\*smoothstep\(\.52,\.70,smoothUp\)\*smoothstep\(\.52,\.70,faceUp\);\s+#endif/.test(f));
 assert.ok(f.includes('rock=mix(rock,poetMineral,poetContext*.68*(1.0-poetGreenSupport))'));
 assert.ok(f.includes('diffuseColor.rgb=mix(diffuseColor.rgb,poetContinuousSoil,poetFinish*(1.0-poetGreenSupport))'));
 assert.ok(f.includes('diffuseColor.rgb=mix(base,rock,mineralBlend)'));
 for(const up of [0,.52,.61,.7,1]) for(const green of [0,.25,1]){
  const support=poetGardenGreenSupport(up,up,green);
  assert.ok(support>=0&&support<=green);
  assert.equal(poetGardenGreenSupport(up,up,green,false),0);
  assert.equal(poetGardenGreenSupport(up,.52,green),0);
 }
 console.log('CIVITA-GARDEN-SOURCE-GREEN-SUPPORT-OK');
}

// MAYOR-373: actual source exterior triangles, seam and sampler must agree.
{
 const {buildOuterSeamPlan,refineOuterScarpPlan,sampleOuterSeam,stitchedOuterGeometry}=await import('../web/civita-dem-seam.mjs');
 const {createScarpPlan}=await import('../web/civita-scarp-refinement.mjs');
 const {decodeDem}=await import('../web/civita-measured-terrain.js');
 const data=JSON.parse(readFileSync(new URL('../web/data/civita-dbt.json',import.meta.url),'utf8'));
 const walks=JSON.parse(readFileSync(new URL('../web/data/civita-walks.json',import.meta.url),'utf8'));
 const load=k=>{const g=data.dem[k],b=readFileSync(new URL('../web/data/'+g.file,import.meta.url));return decodeDem(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),g,data.dem.encoding);};
 const inner=load('inner'),outer=load('outer'),base=buildOuterSeamPlan(inner,outer);
 const p=refineOuterScarpPlan(outer,base,data,walks,createScarpPlan),s=p.outerScarp;
 assert.ok(s.controls>0,'actual mapped scarp controls in the outer study area');
 assert.ok(s.selected>0,'actual exterior relief change required');
 assert.equal(p.positions.length-base.positions.length,3*s.selected);
 assert.equal(p.indices.length-base.indices.length,6*s.selected);
 assert.deepEqual(p.positions.slice(0,base.positions.length),base.positions,'existing elevations and seam immutable');
 for(const [k,tri] of base.special)assert.deepEqual(p.special.get(k),tri,'transition triangulation unchanged');
 const g=stitchedOuterGeometry(THREE,outer,p);
 assert.equal(g.index.count,p.indices.length);
 for(const q of p.outerScarpControls){
  const [x,z,y]=q.p,old=sampleOuterSeam(outer,base,x,z),now=sampleOuterSeam(outer,p,x,z);
  assert.deepEqual(data.scarps[q.sourceLine][q.sourcePoint],q.p);
  assert.ok(Math.abs(now-y)<.002,'rendered sampler reaches actual source point');
  assert.ok(Math.abs(old-y)>.70,'nontrivial improvement over old surface');
 }
 assert.equal(refineOuterScarpPlan(outer,base,data,null,createScarpPlan).outerScarp.selected,0);
 console.log('CIVITA-OUTER-SCARP-SOURCE-OK',JSON.stringify(s));
 g.dispose();
}


// MAYOR-374: segment-derived coarse relief is additive and preserves survey controls.
{
 const {buildOuterSeamPlan,refineOuterScarpPlan,sampleOuterSeam}=await import('../web/civita-dem-seam.mjs');
 const {createScarpPlan}=await import('../web/civita-scarp-refinement.mjs');
 const {createSegmentScarpPlan}=await import('../web/civita-scarp-segments.mjs');
 const {decodeDem}=await import('../web/civita-measured-terrain.js');
 const data=JSON.parse(readFileSync(new URL('../web/data/civita-dbt.json',import.meta.url),'utf8'));
 const walks=JSON.parse(readFileSync(new URL('../web/data/civita-walks.json',import.meta.url),'utf8'));
 const load=k=>{const g=data.dem[k],b=readFileSync(new URL('../web/data/'+g.file,import.meta.url));return decodeDem(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),g,data.dem.encoding);};
 const inner=load('inner'),outer=load('outer'),base=buildOuterSeamPlan(inner,outer);
 const measured=refineOuterScarpPlan(outer,base,data,walks,createScarpPlan);
 const next=refineOuterScarpPlan(outer,base,data,walks,createScarpPlan,createSegmentScarpPlan);
 assert.equal(next.outerScarp.selectedMeasured,measured.outerScarp.selected);
 const additions=next.outerScarpControls.filter(q=>q.sourceKind==='segment-interpolated');
 assert.equal(additions.length,next.outerScarp.selectedDerived);
 assert.ok(additions.length>0,'actual source-supported segment additions required');
 const prior=new Set(measured.outerScarpControls.map(q=>q.key));
 for(const q of measured.outerScarpControls){const [x,z,y]=q.p;assert.ok(Math.abs(sampleOuterSeam(outer,next,x,z)-y)<.002);}
 for(const q of additions){
  assert.ok(!prior.has(q.key));
  const a=data.scarps[q.sourceLine][q.sourceSegment],b=data.scarps[q.sourceLine][q.sourceSegment+1];
  assert.ok(q.sourceT>0&&q.sourceT<1);
  for(let j=0;j<3;j++)assert.ok(Math.abs(q.p[j]-(a[j]+(b[j]-a[j])*q.sourceT))<1e-6);
  assert.ok(Math.abs(sampleOuterSeam(outer,next,q.p[0],q.p[1])-q.p[2])<.002);
 }
 assert.deepEqual(next.positions.slice(0,base.positions.length),base.positions);
 for(const [k,tri] of base.special)assert.deepEqual(next.special.get(k),tri);
 assert.equal(next.indices.length-measured.indices.length,6*additions.length);
 console.log('CIVITA-OUTER-SCARP-BREAKLINES-OK',JSON.stringify(next.outerScarp));
}

// MAYOR-375: disjoint valley band, real source provenance and immutable near mesh.
{
 const {buildOuterSeamPlan,refineOuterScarpPlan,extendOuterScarpPlan,sampleOuterSeam}=await import('../web/civita-dem-seam.mjs');
 const {createScarpPlan}=await import('../web/civita-scarp-refinement.mjs');
 const {createSegmentScarpPlan}=await import('../web/civita-scarp-segments.mjs');
 const {decodeDem}=await import('../web/civita-measured-terrain.js');
 const data=JSON.parse(readFileSync(new URL('../web/data/civita-dbt.json',import.meta.url),'utf8'));
 const walks=JSON.parse(readFileSync(new URL('../web/data/civita-walks.json',import.meta.url),'utf8'));
 const load=k=>{const g=data.dem[k],b=readFileSync(new URL('../web/data/'+g.file,import.meta.url));return decodeDem(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),g,data.dem.encoding);};
 const inner=load('inner'),outer=load('outer'),base=buildOuterSeamPlan(inner,outer);
 const prior=refineOuterScarpPlan(outer,base,data,walks,createScarpPlan,createSegmentScarpPlan);
 const p=extendOuterScarpPlan(outer,base,data,walks,createScarpPlan,createSegmentScarpPlan);
 const band=p.outerScarp.valleyBand,extra=p.outerScarpControls.slice(prior.outerScarpControls.length);
 assert.ok(band.selected>0,'actual additional source-supported valley relief required');
 assert.deepEqual(p.outerScarpControls.slice(0,prior.outerScarpControls.length),prior.outerScarpControls);
 assert.deepEqual(p.positions.slice(0,prior.positions.length),prior.positions);
 for(const [k,tri] of prior.special)assert.deepEqual(p.special.get(k),tri);
 assert.equal(extra.length,band.selected);
 assert.equal(p.indices.length-prior.indices.length,6*extra.length);
 assert.equal(new Set(p.outerScarpControls.map(q=>q.key)).size,p.outerScarpControls.length);
 for(const q of extra){
  const k=Math.floor(q.key/2),x=outer.extent[0]+k%outer.cols*outer.step,z=outer.extent[1]+Math.floor(k/outer.cols)*outer.step,h=base.hole;
  assert.ok(x+outer.step<=h[0]-250||x>=h[2]+250||z+outer.step<=h[1]-250||z>=h[3]+250);
  if(q.sourceKind==='measured')assert.deepEqual(q.p,data.scarps[q.sourceLine][q.sourcePoint]);
  else{const a=data.scarps[q.sourceLine][q.sourceSegment],b=data.scarps[q.sourceLine][q.sourceSegment+1];assert.ok(q.sourceT>0&&q.sourceT<1);for(let j=0;j<3;j++)assert.ok(Math.abs(q.p[j]-(a[j]+(b[j]-a[j])*q.sourceT))<1e-6);}
  assert.ok(Math.abs(sampleOuterSeam(outer,p,q.p[0],q.p[1])-q.p[2])<.002);
 }
 console.log('CIVITA-OUTER-VALLEY-BAND-OK',JSON.stringify(p.outerScarp));
}


// MAYOR-377: exact exhaustive/indexed parity on real source terrain, including negative coordinates.
{
 const {scarpSpatialLookup,scarpRefinement}=await import('../web/civita-scarp-refinement.mjs');
 const {deriveScarpSegmentControls}=await import('../web/civita-scarp-segments.mjs');
 const {decodeDem}=await import('../web/civita-measured-terrain.js');
 const data=JSON.parse(readFileSync(new URL('../web/data/civita-dbt.json',import.meta.url),'utf8'));
 const walks=JSON.parse(readFileSync(new URL('../web/data/civita-walks.json',import.meta.url),'utf8'));
 const fixture=[[-16,-16,-16,-16],[-32,-32,0,0],[16,16,16,16],[10000,10000,10001,10001],[-10000,-10000,10000,10000]];
 const query=scarpSpatialLookup(fixture,v=>v);
 assert.ok(query(-16,-16,0).includes(fixture[0]));
 assert.ok(query(0,0,0).includes(fixture[1]));
 assert.ok(query(0,0,0).includes(fixture[4]));
 assert.ok(!query(0,0,0).includes(fixture[3]));
 assert.ok(query(15,15,1).includes(fixture[2]));
 let n=0;
 for(const key of ['inner','outer']){
  const g=data.dem[key],buf=readFileSync(new URL('../web/data/'+g.file,import.meta.url)),grid=decodeDem(buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength),g,data.dem.encoding);
  const bounds=key==='inner'?[-438,-108,176,166]:[-650,-350,400,400];
  const a=scarpRefinement(grid,data,walks,{bounds,spatialIndex:false});
  const b=scarpRefinement(grid,data,walks,{bounds});
  assert.deepEqual(b,a,'protected features and actual selected triangles must be identical');
  const s=deriveScarpSegmentControls(grid,data,{bounds,allowMeasuredCells:true,spatialIndex:false});
  const t=deriveScarpSegmentControls(grid,data,{bounds,allowMeasuredCells:true});
  assert.deepEqual(t,s,'ambiguous source segment exclusion must be identical');
  n+=b.selected.length; console.log('CIVITA-SCARP-INDEX-PARITY',JSON.stringify({grid:key,controls:b.controls.length,selected:b.selected.length,derived:t.length,rejected:b.rejected}));
 }
 assert.ok(n>0);
}

 // MAYOR-388: source-gated 1m boundary cells extend an existing admitted footprint only.
 {
  const {planContinuousWoodland,planWoodlandBoundaryInfill,woodlandCoverBlocks}=await import('../web/civita-continuous-woodland.mjs');
  const extent=[0,0,6,4],weight=(x,z)=>x<=3?1:0,height=(x,z)=>.1*x-.07*z;
  const data={volumes:[{ring:[[-20,-20],[-18,-20],[-18,-18],[-20,-18]],base_y:30}],trees_measured:[],paths:[]};
  const walks={routes:[{points:[[-30,-30,1],[-29,-30,1]]}]};
  const base=planContinuousWoodland(extent,weight,height,data,walks),snapshot=JSON.stringify(base);
  assert.equal(base.cells.length,2);assert.equal(base.areaM2,8);
  const fine=planWoodlandBoundaryInfill(extent,weight,height,data,walks,base);
  assert.equal(fine.areaM2,4);assert.equal(JSON.stringify(base),snapshot);assert.equal(fine.disconnected,0);
  assert.ok(fine.cells.every(c=>c.x===2&&c.samples.every(p=>p.w>=.92&&Number.isFinite(p.y))));
  const positions=[...woodlandCoverBlocks(fine,{maxRelief:.28}).values()].flatMap(b=>b.positions);
  assert.equal(positions.length,fine.cells.length*72);
  for(let i=0;i<positions.length;i+=3){const [x,y,z]=positions.slice(i,i+3);assert.ok(y-height(x,z)>=.035-1e-8&&y-height(x,z)<=.28+1e-8);if(x===2)assert.ok(Math.abs(y-height(x,z)-.035)<1e-8);}
  const disconnectedWeight=(x,z)=>x<=2||x>=3?1:0;
  const blocked=planWoodlandBoundaryInfill(extent,disconnectedWeight,height,data,walks,base);
  assert.ok(blocked.cells.every(c=>c.x!==3),'Isolated cells not connected to admitted footprint must remain empty');
  assert.equal(planWoodlandBoundaryInfill(extent,weight,height,data,walks,base,0).areaM2,0);
  const route={routes:[{points:[[2,-1,1],[2,5,1]]}]};
  assert.equal(planWoodlandBoundaryInfill(extent,weight,height,data,route,base).areaM2,0);
  console.log('CIVITA-WOODLAND-BOUNDARY-INFILL-OK',JSON.stringify({coarseM2:base.areaM2,fineM2:fine.areaM2,triangles:positions.length/9}));
 }

await import('./civita_scarp_multipoint_probe.mjs');

// MAYOR-389: an absent primary or secondary must retain the original index topology.
{
 const {scarpFanIndices,refineInnerScarpMultiPlan,refineOuterScarpMultiPlan}=await import('../web/civita-scarp-multipoint.mjs');
 assert.deepEqual(scarpFanIndices(0,1,2),[0,1,2]);
 assert.deepEqual(scarpFanIndices(0,1,2,3),[0,1,3,1,2,3,2,0,3]);
 assert.equal(refineInnerScarpMultiPlan(null,null,null),null);
 assert.equal(refineOuterScarpMultiPlan(null,null,null),null);
}


// MAYOR-402: the same source-colour gates govern broad neutral and green
// terrain, independent of the garden polygon. No new plant or height claim.
{
 const {terrainDrapeContinuity,terrainMineralBlend,terrainMaterial}=await import('../web/civita-measured-terrain.js');
 const calc=terrainDrapeContinuity;
 const nearNeutral=[.41,.405,.40],green=[.16,.38,.08],brown=[.45,.25,.12];
 const low=calc(.2,.86,.77,...nearNeutral),high=calc(.95,.86,.77,...nearNeutral);
 assert.ok(Math.abs(low-high)<1e-8,'adjacent moderate neutral faces use the same continuous colour blend');
 assert.equal(calc(.95,.86,.77,...brown),terrainMineralBlend(.95,.86,.77),'non-neutral, non-green source unchanged');
 assert.equal(calc(.9,.84,.24,...green),1,'vertical source-green pixel is still mineral');
 assert.equal(calc(.9,.84,.24,...nearNeutral),1,'vertical neutral pixel is still mineral');
 assert.equal(calc(.7,.84,.84,...green,false),terrainMineralBlend(.7,.84,.84),'missing source map unchanged');
 assert.equal(calc(.7,.84,.84,NaN,.2,.3),terrainMineralBlend(.7,.84,.84));
 assert.ok(calc(.7,.84,.84,...green)<terrainMineralBlend(.7,.84,.84),'source-green moderate slopes retain source tone');
 for(const rgb of [nearNeutral,green,brown])for(let f=0;f<=1;f+=.025)for(let s=0;s<=1;s+=.05){
  const value=calc(.6,s,f,...rgb);assert.ok(Number.isFinite(value)&&value>=0&&value<=1);
  if(f<=.26)assert.equal(value,1);
 }
 const shader={uniforms:{},vertexShader:'#include <common>\n#include <fog_vertex>',fragmentShader:'#include <common>\n#include <color_fragment>\n#include <normal_fragment_maps>'};
 terrainMaterial({MeshStandardMaterial:class{constructor(){this.userData={};}}},-3).onBeforeCompile(shader);
 assert.ok(shader.fragmentShader.includes('float sourceNeutral=')&&shader.fragmentShader.includes('float sourceGreenSupport='));
 assert.ok(shader.fragmentShader.includes('mineralBlend=max(1.0-smoothstep(.26,.52,faceUp)'));
 console.log('CIVITA-SOURCE-DRAPE-CONTINUITY-OK',JSON.stringify({neutral:[low,high],green:calc(.7,.84,.84,...green),old:terrainMineralBlend(.7,.84,.84)}));
}


// MAYOR-403: fine woodland mesh candidates are constrained by the EXISTING
// colour drape, not surveyed plants. Preserve the old planner, screen all
// new roots and require source/terrain support at every geometry vertex.
{
 const {woodlandUnderstoryPlan,woodlandLobes,woodlandUnderstoryVertex}=await import('../web/civita-measured-terrain.js');
 const grid={extent:[190,190,215,215]},x=201.25,z=201.25;
 const mask=(px,pz)=>Math.max(Math.abs(px-x),Math.abs(pz-z))<=1.500001?1:0;
 const level=()=>-30;
 const old=woodlandUnderstoryPlan(grid,mask,level);
 assert.equal(old.length,0,'coarse lattice misses the narrow synthetic source patch');
 const next=woodlandUnderstoryPlan(grid,mask,level,{}, {fineInfill:true});
 assert.equal(next.length,1);
 const p=next[0];assert.equal(p.x,x);assert.equal(p.z,z);assert.equal(p.radius,1.5);assert.equal(p.fineInfill,true);
 assert.deepEqual(woodlandUnderstoryPlan(grid,mask,level,{trees_measured:[[x,z,-30]]},{fineInfill:true}),[]);
 assert.deepEqual(woodlandUnderstoryPlan(grid,mask,level,{trees_scattered:[[x,z,-30]]},{fineInfill:true}),[]);
 assert.deepEqual(woodlandUnderstoryPlan(grid,mask,level,{paths:[{points:[[x-8,z],[x+8,z]]}]},{fineInfill:true}),[]);
 assert.deepEqual(woodlandUnderstoryPlan(grid,()=>0,level,{}, {fineInfill:true}),[]);
 assert.deepEqual(woodlandUnderstoryPlan(grid,mask,()=>NaN,{}, {fineInfill:true}),[]);
 assert.deepEqual(woodlandUnderstoryPlan(grid,mask,(px)=>px<x?-30:-28,{}, {fineInfill:true}),[]);
 const lobes=woodlandLobes(p,level);assert.equal(lobes.length,2);
 for(const l of lobes){
  const center=woodlandUnderstoryVertex(p,l,[0,0,0],level,mask);assert.ok(center?.every(Number.isFinite));
  assert.equal(woodlandUnderstoryVertex(p,l,[0,0,0],level,()=>0),null);
 }
 const broad=()=>1, baseline=woodlandUnderstoryPlan(grid,broad,level);
 const expanded=woodlandUnderstoryPlan(grid,broad,level,{}, {fineInfill:true});
 assert.deepEqual(expanded.slice(0,baseline.length),baseline);
 assert.ok(expanded.length<=Math.min(480,baseline.length+96));
 for(let i=baseline.length;i<expanded.length;i++)for(let j=0;j<i;j++){
  const a=expanded[i],b=expanded[j];assert.ok(Math.hypot(a.x-b.x,a.z-b.z)>=a.radius+b.radius+.1-1e-9);
 }
 console.log('CIVITA-WOODLAND-LEDGE-SUPPORT-OK',JSON.stringify({syntheticNarrow:next.length,baseline:baseline.length,expanded:expanded.length}));
}

// MAYOR-404: western ledges outside the old +/-260m clip.
{
 const {woodlandUnderstoryPlan}=await import('../web/civita-measured-terrain.js');
 const grid={extent:[-370,85,-330,120]},x=-351.75,z=101.5;
 const mask=(px,pz)=>Math.max(Math.abs(px-x),Math.abs(pz-z))<=1.500001?1:0;
 const level=()=>-30,diagnostics={};
 assert.equal(woodlandUnderstoryPlan(grid,mask,level).length,0);
 const result=woodlandUnderstoryPlan(grid,mask,level,{}, {fineInfill:true,fineDiagnostics:diagnostics});
 assert.equal(result.length,1);assert.equal(result[0].x,x);assert.equal(result[0].z,z);
 assert.deepEqual(diagnostics.extent,grid.extent);assert.equal(diagnostics.accepted,1);
 assert.equal(diagnostics.visited,diagnostics.core+diagnostics.source+diagnostics.root+diagnostics.existing+diagnostics.obstacle+diagnostics.samples+diagnostics.relief+diagnostics.qualified);
 const blocked={};assert.deepEqual(woodlandUnderstoryPlan(grid,mask,level,{trees_measured:[[x,z,-30]]},{fineInfill:true,fineDiagnostics:blocked}),[]);assert.ok(blocked.root>0);
 console.log('CIVITA-WOODLAND-FULL-EXTENT-OK',JSON.stringify(diagnostics));
}

// MAYOR-405: evidence reads actual installed buffer coordinates, not planned bounds.
{
 const {finePatchEvidence}=await import('../web/civita-measured-terrain.js');
 const attr=points=>({count:points.length,getX:i=>points[i][0],getY:i=>points[i][1],getZ:i=>points[i][2]});
 const g={attributes:{position:attr([[0,9,0],[1,11,0],[0,10,1]]),color:attr([[.1,.2,.3],[.2,.3,.4],[.1,.4,.2]])}};
 const row={id:'test',firstVertex:0,vertexCount:3};
 const e=finePatchEvidence(g,row,()=>10,()=>1);
 assert.deepEqual(e.localBounds,{min:[0,9,0],max:[1,11,1]});assert.deepEqual(e.terrainDelta,[-1,1]);assert.deepEqual(e.widthXZ,[1,1]);assert.equal(e.triangles,1);assert.equal(e.unsupportedVertices,0);assert.equal(e.species,null);
 assert.equal(finePatchEvidence(g,row,()=>NaN,()=>0).unsupportedVertices,3);
 assert.throws(()=>finePatchEvidence(g,{...row,firstVertex:1},()=>10,()=>1),RangeError);
 console.log('CIVITA-FINE-PATCH-EVIDENCE-OK');
}

// MAYOR-406: broad phase must never alter the exact clearance predicate.
{
 const {woodlandObstacleIndex}=await import('../web/civita-measured-terrain.js');
 const boxes=[[-16,-16,0,0],[16,2,32,7],[-2,-1,2,1]],segments=[[[-55,-17],[50,31]],[[16,16],[16,16]],[[-100000,100],[100000,100]]],radius=6;
 const indexed=woodlandObstacleIndex(boxes,segments,radius);
 let checks=0;for(let x=-64;x<=64;x+=.5)for(let z=-64;z<=112;z+=.5){
  const expected=boxes.some(b=>x>=b[0]&&x<=b[2]&&z>=b[1]&&z<=b[3])||segments.some(([a,b])=>{const dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));return Math.hypot(x-a[0]-dx*t,z-a[1]-dz*t)<radius;});
  assert.equal(indexed(x,z),expected);checks++;
 }
 console.log('CIVITA-WOODLAND-CLEARANCE-INDEX-OK',checks);
}

 // MAYOR-431: existing woodland triangle interiors, source and support guard.
 {
  const {refineWoodlandTriangle,woodlandCoverBlocks,woodlandCoverNormals}=await import('../web/civita-continuous-woodland.mjs');
  const p=[[0,.2,0],[0,.2,1],[1,.2,0]],g=[0,0,0];
  for(const sign of [-1,1]){
   const r=refineWoodlandTriangle(p,g,2,()=>sign*.1,()=>1,()=>.2);
   assert.equal(r.reason,'refined');assert.ok(Math.abs(r.correction-sign*.1)<1e-10);assert.equal(r.areaM2,.5);
  }
  assert.equal(refineWoodlandTriangle(p,g,2,()=>0,()=>1,()=>.2).reason,'small');
  assert.equal(refineWoodlandTriangle(p,g,2,()=>0,()=>NaN,()=>.2).reason,'source');
  assert.equal(refineWoodlandTriangle(p,g,2,()=>1,()=>1,()=>.2).reason,'height');
  const ring=[[0,0],[0,.5],[0,1],[.5,1],[1,1],[1,.5],[1,0],[.5,0],[.5,.5]],cells=[];
  for(let i=0;i<5;i++)for(let j=0;j<5;j++)cells.push({i,j,x:i*2,z:j*2,samples:ring.map(([a,b])=>({x:2*(i+a),y:0,z:2*(j+b),w:1}))});
  const plan={cells},base=woodlandCoverBlocks(plan);
  const stats=()=>({checked:0,refined:0,refinedAreaM2:0,maxCorrectionM:0,bySector:{},rejected:{},budgetSkipped:0});
  const r={heightAt:()=>.1,weightAt:()=>1,stats:stats()};
  const result=woodlandCoverBlocks(plan,{refinement:r});
  const old=[...base.values()].flatMap(b=>b.positions),next=[...result.values()].flatMap(b=>b.positions);
  assert.ok(r.stats.refined>0);assert.equal(next.length/9,old.length/9+2*r.stats.refined);
  assert.equal(r.stats.checked,r.stats.refined+Object.values(r.stats.rejected).reduce((a,b)=>a+b,0));
  const area=ps=>{let a=0;for(let i=0;i<ps.length;i+=9)a+=Math.abs((ps[i+3]-ps[i])*(ps[i+8]-ps[i+2])-(ps[i+5]-ps[i+2])*(ps[i+6]-ps[i]))/2;return a;};
  assert.ok(Math.abs(area(old)-area(next))<1e-8);assert.equal(area(old),100);
  const vertices=new Set();for(let i=0;i<next.length;i+=3)vertices.add(next.slice(i,i+3).join(','));
  for(let i=0;i<old.length;i+=3)assert.ok(vertices.has(old.slice(i,i+3).join(',')));
  assert.ok([...woodlandCoverNormals(result).values()].every(n=>n.every(Number.isFinite)));
  const denied={heightAt:()=>.1,weightAt:()=>0,stats:stats()};
  assert.deepEqual(woodlandCoverBlocks(plan,{refinement:denied}),base);assert.equal(denied.stats.refined,0);
  console.log('CIVITA-WOODLAND-INTERIOR-REFINEMENT-OK',JSON.stringify(r.stats));
 }

 // MAYOR-432: expand only connected, independently source-screened 1m gaps.
 {
  const {woodlandGapCandidates,planWoodlandGapFill,planContinuousWoodland,woodlandCoverBlocks}=await import('../web/civita-continuous-woodland.mjs');
  const extent=[0,0,8,8],weight=()=>1,height=(x,z)=>.1*x-.07*z;
  const data={volumes:[{ring:[[-20,-20],[-18,-20],[-18,-18],[-20,-18]],base_y:30}],trees_measured:[],paths:[]},walks={routes:[{points:[[-30,-30,1],[-29,-30,1]]}]};
  const base={cells:[{i:0,j:0}]},fine=planContinuousWoodland(extent,weight,height,data,walks,{step:1,candidateCells:new Set(['2,0','2,2','3,1'])});
  const snapshot=JSON.stringify(fine),candidates=woodlandGapCandidates(base,fine),next=planWoodlandGapFill(extent,weight,height,data,walks,base,fine);
  assert.ok(candidates.has('2,1'));assert.equal(next.gapFill.addedCells,4);assert.equal(next.areaM2,7);assert.equal(JSON.stringify(fine),snapshot);
  assert.deepEqual(next.cells.slice(0,fine.cells.length),fine.cells);
  assert.equal(new Set(next.cells.map(c=>c.i+','+c.j)).size,next.cells.length);
  assert.deepEqual([...woodlandGapCandidates(base,{...fine,cells:[...fine.cells].reverse()})],[...candidates]);
  assert.equal(woodlandGapCandidates(base,fine,0).size,0);
  assert.equal(planWoodlandGapFill(extent,()=>0,height,data,walks,base,fine).gapFill.addedCells,0);
  assert.equal(planWoodlandGapFill(extent,weight,height,data,{routes:[{points:[[2,-1,1],[2,5,1]]}]},base,fine).gapFill.addedCells,0);
  assert.equal([...woodlandCoverBlocks(next,{maxRelief:.28}).values()].reduce((n,b)=>n+b.positions.length/9,0),8*next.cells.length);
  console.log('CIVITA-WOODLAND-GAP-FILL-OK',JSON.stringify(next.gapFill));
 }

 // MAYOR-433: second batch retains first-pass selection, balances districts,
 // never uses a newly admitted candidate as a seed, and remains source-gated.
 {
  const {woodlandDistrictGapCandidates,woodlandGapCandidates,planWoodlandGapFill,planContinuousWoodland}=await import('../web/civita-continuous-woodland.mjs');
  const extent=[-8,-8,8,8],base={cells:[]},fine={cells:[]};
  for(const [i,j] of [[1,1],[9,1],[1,9],[9,9]])for(const [dx,dz] of [[0,0],[2,0],[0,2],[2,2]])fine.cells.push({i:i+dx,j:j+dz});
  const one=woodlandDistrictGapCandidates(extent,base,fine,4);
  assert.deepEqual([...one.first],[...woodlandGapCandidates(base,fine,4)]);
  assert.equal(one.extra.size,4);
  assert.ok([...one.extra].every(k=>!one.first.has(k)));
  assert.deepEqual([...woodlandDistrictGapCandidates(extent,base,{cells:[...fine.cells].reverse()},4).extra],[...one.extra]);
  assert.equal(woodlandDistrictGapCandidates(extent,base,fine,0).extra.size,0);
  const data={volumes:[{ring:[[-30,-30],[-29,-30],[-29,-29],[-30,-29]],base_y:30}]},walks={routes:[{points:[[-30,-30,1],[-29,-30,1]]}]};
  const actual=planContinuousWoodland(extent,()=>1,()=>0,data,walks,{step:1,candidateCells:new Set(fine.cells.map(c=>c.i+','+c.j))});
  const out=planWoodlandGapFill(extent,()=>1,()=>0,data,walks,base,actual,4);
  assert.equal(out.gapFill.firstAccepted,4);assert.equal(out.gapFill.districtAccepted,4);assert.equal(out.areaM2,actual.cells.length+8);
  assert.equal(new Set(out.cells.map(c=>c.i+','+c.j)).size,out.cells.length);
  assert.equal(planWoodlandGapFill(extent,()=>0,()=>0,data,walks,base,actual,4).gapFill.addedCells,0);
  console.log('CIVITA-WOODLAND-DISTRICT-BUDGET-OK',JSON.stringify(out.gapFill));
 }

 // MAYOR-435: directional tuff relief is bounded, smoothly sector-limited,
 // neutral outside the cap and on flat terrain, and present in actual shader injection.
 {
  const {cliffReliefStretch,terrainMaterial}=await import('../web/civita-measured-terrain.js');
  const n=cliffReliefStretch(0,-40,0,0),s=cliffReliefStretch(0,40,0,0);
  assert.ok(n[1]>n[0]&&s[0]>s[1]);
  assert.deepEqual(cliffReliefStretch(0,-40,0,0,3),[1,1,1]);
  assert.deepEqual(cliffReliefStretch(0,40,0,0,100),[1,1,1]);
  assert.ok(cliffReliefStretch(0,-40,0,0,2).every((v,i)=>Math.abs(v-1-(n[i]-1)*.5)<1e-12));assert.equal(n[0],n[2]);assert.equal(s[0],s[2]);
  for(const v of [[300,0,0,0],[0,300,0,0],[0,0,-100,0],[0,0,0,1],[NaN,0,0,0]])assert.deepEqual(cliffReliefStretch(...v),[1,1,1]);
  for(let x=-180;x<=180;x+=10)for(let z=-130;z<=130;z+=10)for(const h of [-80,-15,0])for(const up of [0,.5,1]){
   const a=cliffReliefStretch(x,z,h,up);assert.ok(a.every(v=>Number.isFinite(v)&&v>=.52-1e-9&&v<=1.42+1e-9));
   assert.ok(a.every((v,i)=>Math.abs(v-cliffReliefStretch(x+.001,z,h,up)[i])<.001));
  }
  const m=terrainMaterial(THREE,-3),sh={uniforms:{},vertexShader:'#include <common>\n#include <fog_vertex>',fragmentShader:'#include <common>\n#include <color_fragment>\n#include <normal_fragment_maps>'};
  m.onBeforeCompile(sh);
  assert.ok(sh.fragmentShader.includes('vec3(1.42,0.52,1.42)')&&sh.fragmentShader.includes('vec3(0.65,1.35,0.65)'));
  assert.ok(sh.fragmentShader.includes('cliffP*.48*rStretch).xyz*rStretch')&&sh.fragmentShader.includes('rWeight*(1.0-smoothstep(1.0,3.0,normalFootprint))'));
  assert.ok(sh.fragmentShader.includes('civitaNoiseGradient(cliffP*.48*rStretch).xyz*rStretch'));
  assert.ok(sh.fragmentShader.includes('civitaNoiseGradient(cliffP*1.35).xyz'));
  console.log('CIVITA-DIRECTIONAL-CLIFF-RELIEF-OK',n,s);
 }
