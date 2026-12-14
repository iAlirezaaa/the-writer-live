/* MAYOR-082: measured volumes become real geometry: heights match the survey, openings stay on free walls,
 * the writer's site stays clear, interpretive parts are deterministic.
 * Usage: node tests/civita_buildings_probe.mjs
 */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildCivitaBuildings,planGateVault,gateOgivalHeight,planOpenings,resolveRoof,roofHeightAt,overlapsSite,wallFoot,renderedWallFoot,ridgeInteriorIntervals,ridgeSupportedIntervals,roofEdgeSegments,drawTufa,drawStreetTufa,streetTimberTint,streetRowEligible,planStreetRows,planFacadeRecesses,streetCorniceProfile,streetRoofUV,ordinaryGableSurfaceStudy,streetChimneySupported,planAlemanniFacade,planAlemanniMuseumFront,ALEMANNI_FACADE_REFERENCE,planPriestFront,planPriestBatter,PRIEST_FRONT_STUDY,masonryStyleForEdge,weatheredWall} from '../web/civita-buildings.js';
import {routeClearanceIndex,planNarrowStoop,planCafeTableDressing} from '../web/civita-street-furnishing.js';
import {decodeDem,createHeightSampler,createTerrainSurfaceSampler,terrainInnerHole,terrainGeometry,validateCivitaDbt} from '../web/civita-measured-terrain.js';
const src=readFileSync(new URL('../web/vendor/three.module.js',import.meta.url),'utf8');
const THREE=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
const file=n=>new URL('../web/data/'+n,import.meta.url);
const data=validateCivitaDbt(JSON.parse(readFileSync(file('civita-dbt.json'),'utf8')));
const buf=g=>{const b=readFileSync(file(g.file));return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);};
const heightAt=createHeightSampler(decodeDem(buf(data.dem.inner),data.dem.inner,data.dem.encoding),decodeDem(buf(data.dem.outer),data.dem.outer,data.dem.encoding));
// The end of each noninteger-length edge has a distinct outward probe at a corner.
const cornerFixture={base_y:10,ring:[[0,0],[1.5,0],[1.5,1.5],[0,1.5]],walls:[[0,-1],[1,0],[0,1],[-1,0]]};
const cornerHeight=(x,z)=>Math.abs(x-1.5)<1e-8&&Math.abs(z+1.2)<1e-8?4:10;
assert.ok(wallFoot(cornerFixture,cornerHeight)<=3.4+1e-9,'outer terminal corner must be grounded');
function coverAt(v,o){
 for(let i=0;i<v.ring.length;i++){
  const a=v.ring[i],b=v.ring[(i+1)%v.ring.length],[ox,oz,cover]=v.walls[i];
  const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
  if(!len)continue;
  const t=((o.x-a[0])*dx+(o.z-a[1])*dz)/(len*len);
  const distance=Math.abs((o.x-a[0])*dz-(o.z-a[1])*dx)/len;
  if(t>=0&&t<=1&&distance<1e-7&&Math.abs(Math.atan2(Math.sin(o.yaw-Math.atan2(ox,oz)),Math.cos(o.yaw-Math.atan2(ox,oz))))<1e-7)return cover;
 }
 return null;
}
for(const v of data.volumes)for(const o of planOpenings(v,heightAt)){
 if(o.kind!=='window')continue;
 const cover=coverAt(v,o);
 if(cover!=null)assert.ok(o.y-.12>=cover-1e-8,'whole window sill clears neighbouring eave: '+v.id);
}

// A concave U must never acquire a ridge cap across its open courtyard.
const uShape=[[0,0],[6,0],[6,6],[4,6],[4,2],[2,2],[2,6],[0,6]];
assert.deepEqual(ridgeInteriorIntervals(uShape,[0,4,1,0]),[[0,2],[4,6]]);
assert.deepEqual(ridgeInteriorIntervals([...uShape].reverse(),[0,4,1,0]),[[0,2],[4,6]]);
assert.deepEqual(ridgeInteriorIntervals(uShape,[0,6,1,0]),[]);
assert.deepEqual(ridgeInteriorIntervals(uShape,[0,4,2,0]),[[0,1],[2,3]]);
let ridgeSegments=0,splitVolumes=0;
for(const v of data.volumes){
 const [cx,cz,dx,dz]=v.roof.ridge,segments=ridgeInteriorIntervals(v.ring,v.roof.ridge);
 if(segments.length>1)splitVolumes++;
 for(const [a,b] of segments){
  ridgeSegments++;assert.ok(b>a);
  for(const f of [.1,.3,.5,.7,.9]){
   const t=a+(b-a)*f,x=cx+dx*t,z=cz+dz*t;
   let inside=false;for(let i=0,j=v.ring.length-1;i<v.ring.length;j=i++){
    const A=v.ring[i],B=v.ring[j];if((A[1]>z)!==(B[1]>z)&&x<(B[0]-A[0])*(z-A[1])/(B[1]-A[1])+A[0])inside=!inside;
   }assert.ok(inside,'ridge cap centreline inside '+v.id);
  }
 }
}
console.log('CIVITA-RIDGE-INTERVALS-OK',{ridgeSegments,splitVolumes});
let gableEdges=0;
for(const v of data.volumes){
 const roof=resolveRoof(v);
 for(let i=0;i<v.ring.length;i++){
  const a=v.ring[i],b=v.ring[(i+1)%v.ring.length],segments=roofEdgeSegments(roof,v.eave_y,a,b);
  if(segments.length===2){gableEdges++;assert.ok(Math.abs(segments[0].hq-(v.eave_y+roof.slope*roof.dmax))<1e-6);assert.equal(segments[0].u1,segments[1].u0);}
  for(const {p,q,hp,hq} of segments)assert.ok(Math.abs(roofHeightAt(roof,v.eave_y,(p[0]+q[0])/2,(p[1]+q[1])/2)-(hp+hq)/2)<1e-6);
 }
}
assert.ok(gableEdges>0);console.log('CIVITA-GABLE-EAVES-OK',gableEdges);

const parent=new THREE.Group(),site={x:83,z:-41};
const renderedSurface=createTerrainSurfaceSampler(decodeDem(buf(data.dem.inner),data.dem.inner,data.dem.encoding),decodeDem(buf(data.dem.outer),data.dem.outer,data.dem.encoding));
const realWalks=JSON.parse(readFileSync(file('civita-walks.json'),'utf8'));
const model=buildCivitaBuildings(THREE,parent,data,heightAt,{site,surfaceHeightAt:renderedSurface,walkClear:routeClearanceIndex(realWalks)});
assert.ok(model.counts.volumes>400);assert.ok(model.counts.windows>500);assert.ok(model.counts.doors>50);
const walls=model.layer.getObjectByName('civita-building-walls');
walls.geometry.computeBoundingBox();
assert.ok(walls.geometry.boundingBox.max.y>27,'bell tower must reach its measured height');
for(const a of walls.geometry.attributes.position.array)assert.ok(Number.isFinite(a));
for(const v of data.volumes.slice(0,120)){
 const roof=resolveRoof(v);
 for(const [x,z] of v.ring)assert.ok(roofHeightAt(roof,v.eave_y,x,z)>=v.eave_y-.01,'wall top never below measured eave: '+v.id);
 const a=planOpenings(v,heightAt),b=planOpenings(v,heightAt);
 assert.deepEqual(a,b,'openings must be deterministic');
 for(const o of a)assert.ok(o.y<v.eave_y,'opening under the eave: '+v.id);
}
assert.ok(data.volumes.some(v=>overlapsSite(v,site)),'writer site overlaps a surveyed volume');
const kept=data.volumes.filter(v=>!overlapsSite(v,site));
assert.ok(kept.every(v=>!overlapsSite(v,site)));
// Cutting the house open must not leave its windows hanging: they belong to the home layer.
const homed=buildCivitaBuildings(THREE,new THREE.Group(),data,heightAt,{home:{volumeId:data.volumes.find(v=>v.id.endsWith('6750-253')).id,facade:{a:[0,0],ox:0,oz:1}}});
assert.equal(homed.homeLayer.getObjectByName('civita-chimneys').count,0,'the house has one chimney, over its fireplace, added with the house');
assert.ok(homed.homeLayer.getObjectByName('civita-window-lintels'),'home windows sit in the home layer');
assert.equal(model.layer.userData.heightsMeasured,true);assert.equal(model.layer.userData.roofsAndOpeningsInterpretive,true);
console.log('CIVITA-BUILDINGS-OK',JSON.stringify(model.counts));

// MAYOR-097: full-width cap support, including an off-centre courtyard notch.
const notch=[[0,0],[6,0],[6,6],[3.2,6],[3.2,3.05],[2.8,3.05],[2.8,6],[0,6]];
assert.equal(ridgeSupportedIntervals(notch,[0,3,1,0]).length,2);
const capInside=(ring,x,z)=>{let c=false;for(let i=0,j=ring.length-1;i<ring.length;j=i++){const a=ring[i],b=ring[j];if((a[1]>z)!==(b[1]>z)&&x<(b[0]-a[0])*(z-a[1])/(b[1]-a[1])+a[0])c=!c;}return c};
let supportedStrips=0;
for(const v of data.volumes){const [cx,cz,dx,dz]=v.roof.ridge,n=Math.hypot(dx,dz);for(const [a,b] of ridgeSupportedIntervals(v.ring,v.roof.ridge)){supportedStrips++;for(let i=0;i<=20;i++)for(const w of [-.13,-.065,0,.065,.13]){const t=a+(b-a)*i/20;assert.ok(capInside(v.ring,cx+dx*t-dz/n*w,cz+dz*t+dx/n*w),'full cap support '+v.id);}}}
assert.ok(supportedStrips>0);console.log('CIVITA-RIDGE-STRIP-SUPPORT-OK',supportedStrips);

 // MAYOR-103: compare actual ray intersections to the rendered terrain sampler.
 {
 const inner={cols:3,rows:3,step:1,extent:[0,0,2,2],heights:new Float32Array([0,0,0,0,4,0,0,0,0])};
 const outer={cols:5,rows:5,step:1,extent:[-1,-1,3,3],heights:new Float32Array(25).fill(-2)};
 const surface=createTerrainSurfaceSampler(inner,outer),bilinear=createHeightSampler(inner,outer);
 const meshes=[new THREE.Mesh(terrainGeometry(THREE,inner),new THREE.MeshBasicMaterial({side:THREE.DoubleSide})),new THREE.Mesh(terrainGeometry(THREE,outer,terrainInnerHole(inner)),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}))];
 meshes[1].position.y=-.05;for(const m of meshes)m.updateMatrixWorld(true);
 let n=0;
 for(let x=-.9;x<2.95;x+=.19)for(let z=-.9;z<2.95;z+=.23){
  const hit=new THREE.Raycaster(new THREE.Vector3(x,10,z),new THREE.Vector3(0,-1,0)).intersectObjects(meshes,false)[0];
  assert.ok(hit&&Math.abs(hit.point.y-surface(x,z))<1e-6,'mesh contact '+x+','+z);n++;
 }
 assert.ok(Math.abs(surface(.5,.5)-bilinear(.5,.5))>.9);
 assert.ok(Number.isNaN(surface(NaN,0))&&Number.isNaN(surface(4,4)));
 assert.ok(Number.isNaN(bilinear(NaN,0)));
 const realSurface=createTerrainSurfaceSampler(decodeDem(buf(data.dem.inner),data.dem.inner,data.dem.encoding),decodeDem(buf(data.dem.outer),data.dem.outer,data.dem.encoding));
 let maxDelta=0,samples=0,worst=null;
 for(const v of data.volumes)for(const [x,z] of v.ring){const a=heightAt(x,z),b=realSurface(x,z);if(Number.isFinite(a)&&Number.isFinite(b)){const delta=Math.abs(a-b);if(delta>maxDelta){maxDelta=delta;worst={volumeId:v.id,x,z,sourceY:a,surfaceY:b};}samples++;}}
 assert.ok(samples>1000&&Number.isFinite(maxDelta));
 console.log('CIVITA-RENDERED-SURFACE-OK',JSON.stringify({raySamples:n,realFootprintSamples:samples,maxDelta,worst}));
 }

 
// MAYOR-108: measured geometry stays put; support samples use the rendered surface separately.
{
 const test=renderedWallFoot(cornerFixture,()=>10,(x,z)=>Math.abs(x-.5)<1e-8&&z===0?3:10);
 assert.ok(test.foot<=2.4+1e-9&&test.sourceFoot===8.8&&test.missing===0);
 const incomplete=renderedWallFoot(cornerFixture,()=>10,()=>NaN);
 assert.ok(incomplete.missing>0&&incomplete.samples===0&&incomplete.foot===incomplete.sourceFoot);
 assert.equal(test.missingBounds,null);assert.equal(incomplete.missingCentre*3,incomplete.missing);
 assert.ok(incomplete.missingBounds.every(Number.isFinite));
 const stats=model.layer.userData.foundationSupport;assert.ok(stats.volumes===model.counts.volumes&&stats.samples>10000);
 assert.ok(stats.lowered>0&&stats.maxLowering>0);
 assert.equal(stats.incompleteVolumes.reduce((n,v)=>n+v.missing,0),stats.missing);
 assert.equal(stats.incompleteVolumes.reduce((n,v)=>n+v.missingCentre,0),stats.missingCentre);
 assert.equal(new Set(stats.incompleteVolumes.map(v=>v.id)).size,stats.incompleteVolumes.length);
 for(const v of stats.incompleteVolumes){assert.ok(kept.some(k=>k.id===v.id));assert.ok(v.boundsXZ.every(Number.isFinite)&&v.boundsXZ[0]<=v.boundsXZ[2]&&v.boundsXZ[1]<=v.boundsXZ[3]);}
 console.log('CIVITA-FOUNDATION-COVERAGE-OK',JSON.stringify({count:stats.incompleteVolumes.length,missing:stats.missing,missingCentre:stats.missingCentre,volumes:stats.incompleteVolumes}));
 let samples=0;
 for(const v of kept){
  const q=renderedWallFoot(v,heightAt,renderedSurface);
  assert.ok(q.foot<=q.sourceFoot+1e-8);
  for(let i=0;i<v.ring.length;i++){
   const a=v.ring[i],b=v.ring[(i+1)%v.ring.length],n=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/.5));
   for(let k=0;k<=n;k++){const f=k/n,y=renderedSurface(a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f);if(Number.isFinite(y)){assert.ok(q.foot<=y-.6+1e-7);samples++;}}
  }
 }
 console.log('CIVITA-BUILDING-RENDERED-FOOT-OK',JSON.stringify({...stats,incompleteVolumes:stats.incompleteVolumes.length,wallLineChecks:samples}));
}

 // MAYOR-147: material variation without moving measured or authored geometry.
 {
 const renderStats=draw=>{const result={strokes:0,rects:0,colors:new Set(),bad:0};
 const check=(...args)=>{if(args.some(x=>!Number.isFinite(x)))result.bad++;};
 const ctx={fillRect(...a){result.rects++;check(...a);},beginPath(){},moveTo:check,lineTo:check,closePath(){},fill(){result.colors.add(this.fillStyle);},stroke(){result.strokes++;},ellipse:check};
 draw(ctx,1024,1024);return {...result,colors:result.colors.size};};
 const old=renderStats(drawTufa),street=renderStats(drawStreetTufa);
 assert.deepEqual(street,renderStats(drawStreetTufa));assert.equal(street.bad,0);
 assert.ok(street.strokes>100&&street.strokes<old.strokes*.8,'coarser street masonry');
 for(const kind of ['door','shutter']){
  const sample=Array.from({length:64},(_,i)=>({x:i*1.37,z:i%7-4,y:i%3}));
  const colors=sample.map(o=>streetTimberTint(o,kind));assert.equal(new Set(colors).size,5);
  assert.deepEqual(colors,sample.map(o=>streetTimberTint(o,kind)));
 }
 for(const name of ['civita-window-inner-shutters','civita-window-shutters','civita-door-leaves','civita-door-arched-leaves']){
  const m=model.layer.getObjectByName(name);assert.ok(m.count>0&&m.instanceColor);
  assert.ok(m.instanceColor.array.every(Number.isFinite));
  const home=homed.homeLayer.getObjectByName(name);assert.equal(home.instanceColor,null,'protected home timber unchanged');
 }
 console.log('CIVITA-STREET-FINISH-OK',JSON.stringify({old,street,volumes:model.counts.volumes,doors:model.counts.doors,windows:model.counts.windows}));
 }

// MAYOR-149: horizontal upper facade study, preserve all ground-level doors/windows.
{
 const totals={eligible:0,changed:0,aligned:0,added:0};
 for(const v of data.volumes){if(!streetRowEligible(v))continue;totals.eligible++;
  const old=planOpenings(v,heightAt,{tagFloors:true}),roof=resolveRoof(v),a=planStreetRows(v,heightAt,roof);
  assert.deepEqual(a,planStreetRows(v,heightAt,roof));
  for(const pred of [o=>o.kind==='door',o=>o.kind==='window'&&o.floorIndex===0])assert.deepEqual(a.openings.filter(pred),old.filter(pred),v.id);
  for(const o of a.openings.filter(o=>o.streetRowStudy)){assert.ok(Math.abs(o.y-(v.base_y+o.floorIndex*3.05+.95))<1e-8,v.id);assert.equal(planFacadeRecesses(v,roof,[o]).length,1);}
  if(a.stats.aligned||a.stats.added)totals.changed++;totals.aligned+=a.stats.aligned;totals.added+=a.stats.added;
 }
 for(const v of data.volumes.filter(v=>/0000036750-253$|0000036770-28[45]$|0000036776-30[01]$|0000040709-/.test(v.id)))assert.equal(streetRowEligible(v),false,v.id);
 const built=model.layer.userData.streetRowStudy;assert.equal(built.interpretive,true);assert.ok(built.volumes>0&&built.added>0);assert.ok(built.aligned<=totals.aligned&&built.added<=totals.added);
 console.log('CIVITA-STREET-ROWS-OK',JSON.stringify({planner:totals,installed:built}));
}

// MAYOR-151: architectural study stays inside existing eave band and excludes house/landmarks.
let corniceVolumes=0,corniceEdges=0;
for(const v of data.volumes){
 const profile=streetCorniceProfile(v);if(!profile)continue;
 corniceVolumes++;assert.ok(streetRowEligible(v)&&v.height_m>=8&&v.area_m2>=110);
 assert.deepEqual(profile[0],[0,0]);assert.deepEqual(profile.at(-1),[.30,0]);
 for(let i=0;i<profile.length;i++){
  const [h,o]=profile[i];assert.ok(h>=0&&h<=.30&&o>=0&&o<=.14);
  if(i)assert.ok(h>=profile[i-1][0]);
 }
 const roof=resolveRoof(v);
 for(let i=0;i<v.ring.length;i++){
  const a=v.ring[i],b=v.ring[(i+1)%v.ring.length];
  if(Math.hypot(b[0]-a[0],b[1]-a[1])<=2||v.walls[i][2]!=null)continue;
  const heights=roofEdgeSegments(roof,v.eave_y,a,b).flatMap(({hp,hq})=>[hp,hq]);
  if(Math.max(...heights)-Math.min(...heights)<.05)corniceEdges++;
 }
}
assert.ok(corniceVolumes>0&&corniceEdges>0);
console.log('CIVITA-STREET-CORNICE-STUDY-OK',{corniceVolumes,corniceEdges});

 // MAYOR-152: the museum identity is attached only to the reviewed palace.
 {
 const v=data.volumes.find(v=>v.id===ALEMANNI_FACADE_REFERENCE.volumeId);
 assert.ok(v);
 const facade=planAlemanniFacade(v,heightAt),p=planAlemanniMuseumFront(facade);
 assert.ok(p&&p.interpretive);assert.equal(p.door.facadeAxis,4);assert.equal(p.stones.length,11);
 assert.equal(planAlemanniMuseumFront(null),null);
 assert.equal(p.signs.length,2,'both museum signs must fit the actual facade');
 const along=o=>((o.x-facade.a[0])*(facade.b[0]-facade.a[0])+(o.z-facade.a[1])*(facade.b[1]-facade.a[1]))/facade.len;
 for(const s of p.signs){
  assert.ok(s.t-s.w/2>0&&s.t+s.w/2<facade.len);
  for(const o of facade.openings)assert.ok(Math.abs(along(o)-s.t)>=(o.w??1.12)/2+(o.frameWidth??.46)+s.w/2+.10||s.y+s.h/2<=o.y-.16||s.y-s.h/2>=o.y+(o.h??2.2)+(o.frameLintel??.32));
 }
 for(const [i,s] of p.stones.entries()){
  assert.ok(s.inner>p.door.w/2&&s.outer>s.inner&&s.start>=0&&s.end<=Math.PI&&s.end>s.start);
  if(i)assert.ok(s.start>p.stones[i-1].end);
 }
 const group=model.layer.getObjectByName('civita-alemanni-museum-front');assert.ok(group&&group.userData.interpretive);
 let banners=0,stones=0;group.traverse(o=>{if(o.name==='museum-banner')banners++;if(o.name==='museum-portal-voussoir')stones++;});
 assert.equal(banners,2);assert.equal(stones,11);
 const jambs=[];group.traverse(o=>{if(o.name==='museum-portal-jamb-block')jambs.push(o);});
 assert.equal(jambs.length,p.jambs.length);
 for(const [i,j] of jambs.entries()){const q=p.jambs[i];assert.equal(j.position.x,q.x);assert.equal(j.position.y,q.y);assert.ok(Math.abs(q.x)-q.w/2>p.door.w/2);assert.ok(q.y-q.h/2>=0&&q.y+q.h/2<=p.door.h-p.door.w/2);}
 assert.ok(facade.courses.some(c=>c.kind==='attic-sill'));
 console.log('CIVITA-ALEMANNI-MUSEUM-FRONT-OK',{banners,stones,jambs:jambs.length});
 }

 // MAYOR-153: physical tile courses and chimney cap envelope.
 {
 const v={seed:43},roof={ridge:[0,0,1,0],slope:.5};
 const a=streetRoofUV(v,roof,2,0),c=streetRoofUV(v,roof,2,1.6),d=streetRoofUV(v,roof,2,-1.6);
 assert.deepEqual(c,d);assert.ok(Math.abs(c[1]-a[1]-Math.hypot(1,.5))<1e-9);
 assert.ok(Math.abs(streetRoofUV(v,roof,3.6,0)[0]-a[0]-1)<1e-9);
 assert.notDeepEqual(streetRoofUV({seed:44},roof,2,0),a);
 assert.ok(streetChimneySupported(uShape,1,4,.5));
 assert.ok(!streetChimneySupported(uShape,1.9,4,.5));
 assert.ok(!streetChimneySupported(uShape,3,4,.5));
 let eligible=0,samples=0;for(const v of data.volumes.filter(streetRowEligible)){
  eligible++;const r=resolveRoof(v);for(const [x,z] of v.ring){assert.ok(streetRoofUV(v,r,x,z).every(Number.isFinite));samples++;}
 }
 assert.ok(eligible>0);console.log('CIVITA-STREET-ROOF-SURFACE-OK',{eligible,samples});
 }

// MAYOR-372: extend existing physical tile distance to smaller ordinary gables.
{
 const selected=data.volumes.filter(v=>ordinaryGableSurfaceStudy(v,resolveRoof(v)));
 assert.ok(selected.length>0,'actual small gable source coverage');
 for(const v of selected){
  const roof=resolveRoof(v),[cx,cz,dx,dz]=roof.ridge;
  assert.ok(!streetRowEligible(v)&&!roof.hip&&roof.slope>0);
  // DBGT-export ridge directions are rounded to four decimals. Use a unit
  // test displacement, then verify the actual rounded-axis projection and
  // the physical metric within the source direction's numerical tolerance.
  const axis=Math.hypot(dx,dz);assert.ok(Math.abs(axis-1)<1e-4);
  const origin=streetRoofUV(v,roof,cx,cz),across=streetRoofUV(v,roof,cx-dz*1.6/axis,cz+dx*1.6/axis);
  assert.ok(Math.abs(across[1]-origin[1]-axis*Math.hypot(1,roof.slope))<1e-7);
  assert.ok(Math.abs(across[1]-origin[1]-Math.hypot(1,roof.slope))<1e-4);
  assert.ok(v.ring.every(([x,z])=>streetRoofUV(v,roof,x,z).every(Number.isFinite)));
 }
 for(const v of data.volumes.filter(v=>/0000036750-253$|0000036770-28[45]$|0000036776-30[01]$|0000040709-|0000034072-003$|0000036755-260$/.test(v.id)))assert.equal(ordinaryGableSurfaceStudy(v,resolveRoof(v)),false);
 console.log('CIVITA-ORDINARY-GABLE-SURFACE-OK',JSON.stringify({volumes:selected.length,footprintM2:selected.reduce((n,v)=>n+v.area_m2,0),ids:selected.map(v=>v.id)}));
}

// MAYOR-155: exact source candidate, no ground-door moves and no partial facade.
{
 const v=data.volumes.find(v=>v.id===PRIEST_FRONT_STUDY.volumeId),legacy=planStreetRows(v,heightAt).openings;
 const p=planPriestFront(v,heightAt,resolveRoof(v),legacy);
 assert.ok(p,'reference elevation must fit its candidate source wall');assert.equal(p.proposed.length,6);
 assert.deepEqual(p.openings.filter(o=>o.kind==='door'),legacy.filter(o=>o.kind==='door'));
 for(const row of [1,2])assert.equal(p.proposed.filter(o=>o.facadeTier===row).length,3);
 assert.equal(planPriestFront(v,()=>NaN,resolveRoof(v),legacy),null);
 assert.equal(planPriestFront(v,heightAt,resolveRoof(v),legacy,()=>true),null);
 assert.equal(model.layer.userData.priestFrontStudy.installed,6);
 assert.equal(model.layer.userData.priestFrontStudy.identityVerified,false);
 assert.ok(model.windows.filter(o=>o.facadeStudy==='priest-house-candidate').every(o=>o.recessDepth===.22));
 console.log('CIVITA-PRIEST-FRONT-OK',JSON.stringify(model.layer.userData.priestFrontStudy));
}

// MAYOR-156: source-specific battered base, guards before any geometry.
{
 const v=data.volumes.find(v=>v.id===PRIEST_FRONT_STUDY.volumeId),openings=planStreetRows(v,heightAt).openings;
 const p=planPriestFront(v,heightAt,resolveRoof(v),openings);assert.ok(p);
 const fixture=planPriestBatter(v,[],()=>v.base_y,()=>true);assert.ok(fixture.length>=2);
 assert.deepEqual(planPriestBatter(v,[],()=>NaN,()=>true),[]);
 assert.deepEqual(planPriestBatter(v,[],()=>v.base_y,()=>false),[]);
 assert.deepEqual(planPriestBatter(v,[],()=>v.base_y,()=>true,()=>true),[]);
 assert.deepEqual(planPriestBatter(v,[],()=>v.base_y,null),[]);
 const study=model.layer.userData.priestBatterStudy;assert.equal(study.identityVerified,false);
 const mesh=model.layer.getObjectByName('civita-priest-battered-base');assert.equal(Boolean(mesh),study.segments.length>0);
 if(mesh)assert.ok(mesh.geometry.attributes.position.count>0);
 assert.ok(study.segments.every(s=>s.end>s.start&&s.top>s.bottom&&s.projection===.42));
 console.log('CIVITA-PRIEST-BATTER-OK',JSON.stringify(study));
}

// MAYOR-160: source-described facade typologies, not inferred building ages.
{
 const mesh=model.layer.getObjectByName('civita-building-walls'),attr=mesh.geometry.attributes.masonryStyle;
 assert.equal(attr.count,mesh.geometry.attributes.position.count);
 const values=new Set(attr.array);assert.deepEqual([...values].sort(),[0,1,2]);
 for(let i=0;i<attr.count;i+=3)assert.ok(attr.getX(i)===attr.getX(i+1)&&attr.getX(i)===attr.getX(i+2),'constant class on each triangle');
 const rec=model.layer.userData.masonryStudy;assert.equal(rec.interpretive,true);
 assert.ok(rec.volumeCount>4);
 for(const r of rec.records){const v=data.volumes.find(v=>v.id===r.volumeId);assert.ok(v&&r.lengthM>0);assert.equal(masonryStyleForEdge(v,r.edge),r.style);assert.ok(!v.id.endsWith('6750-253'));}
 assert.deepEqual(rec.records.filter(r=>r.style===2).map(r=>[r.volumeId,r.edge]),[[ALEMANNI_FACADE_REFERENCE.volumeId,ALEMANNI_FACADE_REFERENCE.edge]]);
 const homeStyles=homed.homeLayer.children.filter(o=>o.geometry?.attributes.masonryStyle).flatMap(o=>Array.from(new Set(o.geometry.attributes.masonryStyle.array)));assert.ok(homeStyles.every(x=>x===0));
 const shader={vertexShader:'#include <common>\n#include <fog_vertex>',fragmentShader:'#include <common>\n#include <color_fragment>'};
 weatheredWall(new THREE.MeshStandardMaterial(),{districtStudy:true}).onBeforeCompile(shader);
 assert.ok(shader.vertexShader.includes('attribute float masonryStyle')&&shader.vertexShader.includes('vMasonryUv=uv;'));
 // GLSL ES 3.00 reserves `patch`; the synthetic hook test alone did not catch this.
 assert.doesNotMatch(shader.fragmentShader,/\bfloat\s+patch\b/);
 assert.match(shader.fragmentShader,/\bfloat stuccoMask\b/);
 assert.match(shader.fragmentShader,/smoothstep\(\.63,\.84,stuccoMask\)/);
 assert.match(shader.fragmentShader,/stucco,coverage\*\.42/);
 assert.ok(shader.fragmentShader.includes('vMasonryStyle>.5')&&shader.fragmentShader.includes('coverage*.42')&&shader.fragmentShader.includes('float wHash'));
 console.log('CIVITA-DISTRICT-MASONRY-OK',JSON.stringify({volumes:rec.volumeCount,edges:rec.records.length,linearM:rec.records.reduce((n,r)=>n+r.lengthM,0),coursedEdges:rec.records.filter(r=>r.style===1).length,stuccoEdges:rec.records.filter(r=>r.style===2).length}));
}

// MAYOR-163: actual installed batches, not only intended opening data.
{
 const eligible=o=>o.recessDepth>=.12&&!o.facadeLandmark&&!o.facadeStudy;
 const expected=[['civita-ordinary-shutter-frames',model.windows.filter(o=>eligible(o)&&o.closed&&o.w>=.55&&o.h>=.7).length],['civita-ordinary-door-panels',model.doors.filter(o=>eligible(o)&&!o.arched&&(o.w??1.12)>=.75&&(o.h??2.2)>=1.8).length]];
 for(const [name,n] of expected){const mesh=model.layer.getObjectByName(name);assert.ok(mesh);assert.equal(mesh.userData.openingCount,n);assert.equal(mesh.count,n*5);assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));assert.equal(mesh.userData.interpretive,true);assert.equal(homed.homeLayer.getObjectByName(name),undefined);}
 assert.ok(expected[0][1]>0);console.log('CIVITA-ORDINARY-TIMBER-STUDY-OK',JSON.stringify(expected));
}

 // MAYOR-167: curved lining retains the entire projected cut and conservatively falls back on high/missing ground.
{
 const passage=JSON.parse(readFileSync(file('civita-walks.json'),'utf8')).passages.find(p=>p.name==='Porta Santa Maria');
 const cut=passage.volumes[0],top=Math.max(...passage.axis.map(p=>heightAt(...p)))+passage.arch_top_above_ground_m;
 const flat=planGateVault(THREE,cut,passage,top,()=>top-6);assert.ok(flat?.triangles.length>16&&flat.skirts.length>0);
 const area=p=>Math.abs(p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+a[0]*b[1]-b[0]*a[1];},0))/2;
 assert.ok(Math.abs(flat.triangles.reduce((s,p)=>s+area(p.map(v=>[v[0],v[2]])),0)-cut.soffit.reduce((s,r)=>s+area(r),0))<1e-6);
 assert.ok(flat.triangles.flat().every(p=>p[1]<=top+1e-9&&p[1]>=top-passage.width_m/2-1e-9));
 assert.ok(flat.triangles.flat().some(p=>p[1]<top-.5));
 const r=passage.width_m/2;
 assert.equal(gateOgivalHeight(0,r,top),top);
 assert.equal(gateOgivalHeight(r,r,top),top-r);
 assert.ok(gateOgivalHeight(r*.5,r,top)<top-r*.25);
 assert.equal(gateOgivalHeight(-r*.5,r,top),gateOgivalHeight(r*.5,r,top));
 const [a,b]=[passage.axis[0],passage.axis.at(-1)],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
 for(const p of flat.triangles.flat()){
  const x=((p[0]-a[0])*(-dz)+(p[2]-a[1])*dx)/len;
  assert.ok(Math.abs(p[1]-gateOgivalHeight(x,r,top))<1e-7);
 }
 assert.equal(planGateVault(THREE,cut,passage,top,()=>top-1),null);
 assert.equal(planGateVault(THREE,cut,passage,top,()=>NaN),null);
 const surface=createTerrainSurfaceSampler(decodeDem(buf(data.dem.inner),data.dem.inner,data.dem.encoding),decodeDem(buf(data.dem.outer),data.dem.outer,data.dem.encoding));
 const actual=planGateVault(THREE,cut,passage,top,surface);assert.ok(actual,'Actual source cut needs adequate vault headroom');
 assert.ok(actual.minClearance>=2.4);
 console.log('CIVITA-GATE-VAULT-OK',JSON.stringify({triangles:actual.triangles.length,skirtPanels:actual.skirts.length,minimumSampledClearance:actual.minClearance,interpretive:true}));
}

// MAYOR-169: original roof construction study, measured footprint unchanged.
{
 const {planStreetEave,planVentedChimney}=await import('../web/civita-buildings.js');
 const study=model.layer.userData.roofConstructionStudy;
 assert.ok(study.interpretive&&study.volumeCount>0&&study.edges.length>0);
 const mesh=model.layer.getObjectByName('civita-roof-construction');
 assert.ok(mesh&&mesh.userData.interpretive);
 const sourceById=new Map(data.volumes.map(v=>[v.id,v]));
 let tiles=0,edgeM=0;
 for(const rec of study.edges){const v=sourceById.get(rec.volumeId);assert.ok(v&&streetRowEligible(v));assert.equal(v.walls[rec.edge][2],null);assert.ok(rec.lengthM>0);assert.ok(Number.isInteger(rec.tiles)&&rec.tiles>=0);tiles+=rec.tiles;edgeM+=rec.lengthM;}
 assert.ok(tiles>0);
 // Two quads per segment plus two quads for each of four tile-profile steps.
 assert.equal(mesh.geometry.attributes.position.count,12*study.edges.length+48*tiles);
 for(const p of mesh.geometry.attributes.position.array)assert.ok(Number.isFinite(p));
 for(const v of data.volumes)for(let i=0;i<v.ring.length;i++){const roof=resolveRoof(v),plans=planStreetEave(v,roof,i);assert.deepEqual(plans,planStreetEave(v,roof,i));if(v.walls[i][2]!=null||!streetRowEligible(v))assert.equal(plans.length,0);}
 const vent=planVentedChimney(3,10,4,.73,.7);assert.equal(vent.posts.length,4);
 for(const p of vent.posts){assert.ok(p.y-p.scale[1]/2<10);assert.ok(p.y+p.scale[1]/2>=vent.cap.y-vent.cap.scale[1]/2);}
 assert.equal(planVentedChimney(3,10,4,0,.5),null);
 assert.equal(model.layer.getObjectByName('civita-chimney-vent-posts').count,4*study.vents.length);
 assert.equal(homed.homeLayer.getObjectByName('civita-chimney-vent-posts').count,0);
 assert.equal(homed.homeLayer.getObjectByName('civita-roof-construction'),undefined);
 console.log('CIVITA-ROOF-CONSTRUCTION-OK',JSON.stringify({volumes:study.volumeCount,edgeSegments:study.edges.length,edgeM,tiles,ventedStacks:study.vents.length,vertices:mesh.geometry.attributes.position.count}));
}

// MAYOR-172: actual surveyed candidates plus conservative full-leaf admission.
{
 const {planVescovileClimbers,VESCOVILE_COURTYARD_STUDY}=await import('../web/civita-buildings.js');
 const candidates=data.volumes.filter(v=>VESCOVILE_COURTYARD_STUDY.volumeIds.includes(v.id));
 assert.equal(candidates.length,2);
 const clear=routeClearanceIndex(realWalks), noSolid=()=>false;
 let total=0;
 for(const v of candidates){
  const openings=planOpenings(v,heightAt),items=planVescovileClimbers(v,openings,renderedSurface,noSolid,clear);
  assert.deepEqual(items,planVescovileClimbers(v,openings,renderedSurface,noSolid,clear));
  assert.deepEqual(planVescovileClimbers(v,openings,renderedSurface),[]);
  assert.deepEqual(planVescovileClimbers(v,openings,()=>NaN,noSolid,clear),[]);
  assert.deepEqual(planVescovileClimbers(v,openings,renderedSurface,()=>true,clear),[]);
  for(const i of items){assert.equal(i.volumeId,v.id);assert.equal(v.walls[i.edge][2],null);assert.ok([i.x,i.y,i.z,...i.scale].every(Number.isFinite));assert.ok(i.y+i.scale[1]<=v.eave_y-.5);assert.ok(clear(i.x,i.z,.55));}
  total+=items.length;
 }
 const f={id:candidates[0].id,ring:[[0,0],[10,0],[10,5],[0,5]],walls:[[0,-1,null],[1,0,4],[0,1,4],[-1,0,4]],base_y:0,eave_y:4};
 const flat=()=>0, allow=()=>true, deny=()=>false;
 const base=planVescovileClimbers(f,[],flat,deny,allow);
 assert.equal(base.length,180);
 const win={x:2.7,z:0,y:0,yaw:Math.PI,w:1,h:2.2};
 assert.ok(planVescovileClimbers(f,[win],flat,deny,allow).length<base.length);
 assert.deepEqual(planVescovileClimbers(f,[],(x,z)=>z<-.1?5:0,deny,allow),[]);
 assert.deepEqual(planVescovileClimbers(f,[],flat,(x,y,z)=>z<-.12,allow),[]);
 assert.deepEqual(planVescovileClimbers(f,[],flat,deny,(x,z)=>z>=-.12),[]);
 assert.deepEqual(planVescovileClimbers({...f,id:'home'},[],flat,deny,allow),[]);
 assert.ok(total>0,'palace study must be visible on admitted survey walls');
 const mesh=model.layer.getObjectByName('civita-vescovile-climbers');
 assert.ok(mesh&&mesh.count>0&&mesh.userData.interpretive);
 assert.equal(mesh.count,mesh.userData.leafCount);
 assert.equal(homed.homeLayer.getObjectByName('civita-vescovile-climbers'),undefined);
 console.log('CIVITA-VESCOVILE-STUDY-OK',JSON.stringify({candidateVolumes:candidates.length,rendered:mesh.userData}));
}

// MAYOR-175: installed facade articulation is bounded, source-specific and never modifies the protected home.
{
 const {NORTH_ARTICULATION_PROFILES,planNorthArticulation}=await import('../web/civita-buildings.js');
 const study=model.layer.getObjectByName('civita-north-articulation');
 assert.ok(study&&study.userData.interpretive&&!study.userData.identityVerified);
 const records=study.userData.records,byId=new Map(data.volumes.map(v=>[v.id,v]));
 assert.ok(records.length>0);assert.equal(study.count,records.length);
 assert.ok(new Set(records.map(r=>r.volumeId)).size>=2);
 for(const r of records){const v=byId.get(r.volumeId);assert.ok(v&&NORTH_ARTICULATION_PROFILES[r.volumeId]);assert.equal(v.walls[r.edge][2],null);assert.ok(r.r>r.l&&r.scale[2]<=.12);assert.ok(r.y-r.scale[1]/2>=v.base_y+2.5);assert.ok([r.x,r.y,r.z,r.yaw,...r.scale].every(Number.isFinite));}
 assert.ok(study.instanceMatrix.array.every(Number.isFinite));assert.equal(homed.homeLayer.getObjectByName('civita-north-articulation'),undefined);
 const v=data.volumes.find(v=>v.id==='VT334_0000036770-282'),roof=resolveRoof(v);
 assert.deepEqual(planNorthArticulation(v,roof,[],()=>NaN),[]);assert.deepEqual(planNorthArticulation(v,roof,[],()=>v.base_y,()=>true),[]);
 assert.deepEqual(planNorthArticulation({...v,id:'unlisted'},roof,[],()=>v.base_y),[]);
 console.log('CIVITA-NORTH-ARTICULATION-OK',JSON.stringify({records:records.length,volumes:[...new Set(records.map(r=>r.volumeId))],courses:records.filter(r=>r.kind==='course').length,quoins:records.filter(r=>r.kind==='quoin').length}));
}

// MAYOR-176: central articulation remains separate from northern study and protected home.
{
 const {CENTRAL_ARTICULATION_PROFILES,NORTH_ARTICULATION_PROFILES,planNorthArticulation}=await import('../web/civita-buildings.js');
 const study=model.layer.getObjectByName('civita-central-articulation');
 assert.ok(study&&study.userData.interpretive&&!study.userData.identityVerified);
 const records=study.userData.records,byId=new Map(data.volumes.map(v=>[v.id,v]));
 assert.equal(study.count,records.length);assert.ok(new Set(records.map(r=>r.volumeId)).size>=2);
 for(const r of records){const v=byId.get(r.volumeId);assert.ok(v&&CENTRAL_ARTICULATION_PROFILES[v.id]&&!NORTH_ARTICULATION_PROFILES[v.id]);assert.equal(v.walls[r.edge][2],null);assert.ok(r.r>r.l&&r.scale[2]<=.12&&r.y-r.scale[1]/2>=v.base_y+2.5);assert.ok([r.x,r.y,r.z,r.yaw,...r.scale].every(Number.isFinite));}
 assert.ok(study.instanceMatrix.array.every(Number.isFinite));assert.ok(study.instanceColor.array.every(Number.isFinite));assert.equal(homed.homeLayer.getObjectByName('civita-central-articulation'),undefined);
 const v=byId.get('VT334_0000036773-293'),roof=resolveRoof(v);assert.deepEqual(planNorthArticulation(v,roof,[],()=>NaN,()=>false,CENTRAL_ARTICULATION_PROFILES),[]);assert.deepEqual(planNorthArticulation(v,roof,[],()=>v.base_y,()=>true,CENTRAL_ARTICULATION_PROFILES),[]);
 console.log('CIVITA-CENTRAL-ARTICULATION-OK',JSON.stringify({records:records.length,volumes:[...new Set(records.map(r=>r.volumeId))]}));
}

// MAYOR-184: broad cross-grade fails but a contained narrower flight fits.
const door184={y:0,yaw:0},steps184=Array.from({length:3},(_,i)=>({x:0,z:.5+i*.32,y:-.08-i*.13,yaw:0,sx:1.5+i*.2,sy:.14,sz:.34}));
const grade184=(x,z)=>Math.abs(x)>.57?.3:-.35;
const narrow184=planNarrowStoop(grade184,door184,steps184);
assert.ok(narrow184);assert.ok(narrow184.width<=1.02);
let previous184=.13;
for(const t of narrow184.treads){assert.ok(t.top<=previous184+1e-9&&previous184-t.top<=.19+1e-9);assert.ok(t.covered&&!t.buried);previous184=t.top;}
assert.ok(narrow184.outerDropMax<=.19+1e-9);
assert.equal(planNarrowStoop(()=>.3,door184,steps184),null);
assert.equal(planNarrowStoop(()=>NaN,door184,steps184),null);
assert.equal(planNarrowStoop(grade184,door184,steps184,()=>true),null);
const table184={x:10,z:20,y:2};
for(const yaw of [0,.4,Math.PI/2]){
 const settings=planCafeTableDressing([table184],yaw);assert.equal(settings.length,2);
 for(const v of settings){assert.ok(Math.hypot(v.x-table184.x,v.z-table184.z)+.073<.36);assert.equal(v.y,table184.y+.02);}
 assert.ok(Math.hypot(settings[0].x-settings[1].x,settings[0].z-settings[1].z)>.146);
}
console.log('MAYOR-184 narrow-stoop and tabletop checks passed');

 // MAYOR-190: western source-envelope frontage, installed geometry and exclusions.
{
 const {WEST_FRONTAGE_PROFILES,planWesternFrontage}=await import('../web/civita-buildings.js');
 const ids=Object.keys(WEST_FRONTAGE_PROFILES),byId=new Map(data.volumes.map(v=>[v.id,v]));
 assert.equal(ids.length,14);assert.ok(ids.every(id=>byId.has(id)));
 assert.ok(!ids.some(id=>id.endsWith('6755-260')||id.endsWith('6750-253')));
 const study=model.layer.getObjectByName('civita-western-frontage');
 assert.ok(study&&study.userData.interpretive&&!study.userData.identityVerified);
 const records=study.userData.records;
 assert.equal(study.count,records.length);assert.ok(new Set(records.map(r=>r.volumeId)).size>=2);
 for(const r of records){
  const v=byId.get(r.volumeId);assert.ok(v&&WEST_FRONTAGE_PROFILES[r.volumeId].edges.includes(r.edge));
  assert.equal(v.walls[r.edge][2],null);assert.ok(r.r>r.l&&r.scale[2]<=.12);
  assert.ok([r.x,r.y,r.z,r.yaw,...r.scale].every(Number.isFinite));
 }
 assert.ok(study.instanceMatrix.array.every(Number.isFinite));
 assert.equal(homed.homeLayer.getObjectByName('civita-western-frontage'),undefined);
 const f={id:ids[0],ring:[[0,0],[10,0],[10,5],[0,5]],walls:[[0,-1,null],[1,0,4],[0,1,null],[-1,0,4]],base_y:0,eave_y:8,height_m:8};
 const roof={ridge:[5,2.5,1,0],dmax:2.5,slope:.3},flat=()=>0,deny=()=>false;
 const items=planWesternFrontage(f,roof,[],flat,deny);
 assert.ok(items.some(r=>r.kind==='belt')&&items.some(r=>r.kind==='quoin'));
 assert.deepEqual(items,planWesternFrontage(f,roof,[],flat,deny));
 assert.deepEqual(planWesternFrontage(f,roof,[],()=>NaN),[]);
 assert.deepEqual(planWesternFrontage(f,roof,[],flat,()=>true),[]);
 assert.deepEqual(planWesternFrontage({...f,id:'unlisted'},roof,[],flat),[]);
 const opening={x:5,z:0,y:2.8,yaw:Math.PI,w:2,h:3};
 assert.ok(planWesternFrontage(f,roof,[opening],flat,deny).filter(r=>r.edge===0).every(r=>r.r<=3.56+1e-9||r.l>=6.44-1e-9||r.y+r.scale[1]/2<=2.42+1e-9||r.y-r.scale[1]/2>=6.26-1e-9));
 console.log('CIVITA-WESTERN-FRONTAGE-OK',JSON.stringify({candidateVolumes:ids.length,installedVolumes:[...new Set(records.map(r=>r.volumeId))],belts:records.filter(r=>r.kind==='belt').length,quoins:records.filter(r=>r.kind==='quoin').length}));
}

// MAYOR-194: actual surveyed campanile polygon; crown is a visual study, not survey data.
{
 const {planBellRoof,agedRoofTileColor,BELL_ROOF_ID}=await import('../web/civita-buildings.js');
 const v=data.volumes.find(q=>q.id===BELL_ROOF_ID),p=planBellRoof(v);
 assert.ok(p&&p.interpretive);assert.equal(p.outer.length,v.ring.length);
 assert.equal(resolveRoof(v).slope,0);assert.ok(p.apex>v.eave_y&&p.apex-v.eave_y<1.2);
 assert.ok(p.wallTop>v.eave_y&&p.wallTop<p.apex);
 const area=r=>Math.abs(r.reduce((n,a,i)=>{let b=r[(i+1)%r.length];return n+a[0]*b[1]-b[0]*a[1];},0))/2;
 assert.ok(Math.abs(area(p.outer)/area(v.ring)-1.08**2)<1e-8);
 for(const q of data.volumes)if(q!==v)assert.equal(planBellRoof(q),null);
 for(let i=0;i<=20;i++)for(let j=0;j<=20;j++){const c=agedRoofTileColor(i/20,j/20);assert.ok(c.every(x=>x>=0&&x<=255));assert.ok(c[0]-c[1]<=35&&c[1]>=c[2]);}
 console.log('CIVITA-BELL-HIP-ROOF-AND-AGED-PALETTE-OK',{sourceVolume:v.id,faces:p.outer.length,roofArea:area(p.outer)});
}

// MAYOR-195: exercise the exact roof/facade deployment guard before review, not only on Pages.
await import('./civita_alemanni_probe.mjs');

// MAYOR-200: district-specific geometry, distinct from earlier western study.
{
 const {CENTRAL_NORTH_FRONTAGE_PROFILES, WEST_FRONTAGE_PROFILES, planWesternFrontage}=await import('../web/civita-buildings.js');
 const ids=Object.keys(CENTRAL_NORTH_FRONTAGE_PROFILES),byId=new Map(data.volumes.map(v=>[v.id,v]));
 assert.equal(ids.length,13);assert.ok(ids.every(id=>byId.has(id)&&!WEST_FRONTAGE_PROFILES[id]&&!id.endsWith('6750-253')));
 for(const id of ids){const v=byId.get(id);for(const edge of CENTRAL_NORTH_FRONTAGE_PROFILES[id].edges)assert.equal(v.walls[edge][2],null);}
 const m=model.layer.getObjectByName('civita-central-north-frontage');assert.ok(m&&m.userData.interpretive&&!m.userData.identityVerified);const records=m.userData.records;
 assert.equal(m.count,records.length);assert.ok(new Set(records.map(r=>r.volumeId)).size>=3);assert.ok(m.instanceMatrix.array.every(Number.isFinite));
 for(const r of records){assert.ok(CENTRAL_NORTH_FRONTAGE_PROFILES[r.volumeId].edges.includes(r.edge)&&r.r>r.l&&r.scale[2]<=.12);assert.ok([r.x,r.y,r.z,r.yaw,...r.scale].every(Number.isFinite));}
 assert.equal(homed.homeLayer.getObjectByName('civita-central-north-frontage'),undefined);
 const v=byId.get(ids[0]),roof=resolveRoof(v);assert.deepEqual(planWesternFrontage(v,roof,[],()=>NaN,()=>false,CENTRAL_NORTH_FRONTAGE_PROFILES),[]);assert.deepEqual(planWesternFrontage(v,roof,[],()=>v.base_y,()=>true,CENTRAL_NORTH_FRONTAGE_PROFILES),[]);
 console.log('CIVITA-CENTRAL-NORTH-FRONTAGE-OK',JSON.stringify({targetVolumes:ids.length,installedVolumes:[...new Set(records.map(r=>r.volumeId))],belts:records.filter(r=>r.kind==='belt').length,quoins:records.filter(r=>r.kind==='quoin').length}));
}

// MAYOR-203: change only the unmeasured fallback pitch of allowlisted volumes.
{
 const {BROAD_ROOF_STUDY_IDS,BROAD_ROOF_FALLBACK_RISE}=await import('../web/civita-buildings.js');
 const changed=[];
 for(const id of BROAD_ROOF_STUDY_IDS){
  const v=data.volumes.find(o=>o.id===id);assert.ok(v,id);
  const prior=v.roof.slope*v.roof.dmax,r=resolveRoof(v),after=r.slope*r.dmax;
  assert.deepEqual(r.ridge,v.roof.ridge);assert.deepEqual(r.halves,v.roof.halves);
  assert.ok(after<=prior+1e-8&&after<=BROAD_ROOF_FALLBACK_RISE+1e-8);
  assert.ok(r.slope>0);assert.equal(v.roof.slope,.36);
  if(prior>after+1e-8)changed.push({id,prior,after,area:v.area_m2});
  const withPoint={...v,roof_point_y:v.eave_y+3};
  assert.ok(Math.abs(resolveRoof(withPoint).slope-Math.min(.55,Math.max(.14,3/v.roof.dmax)))<1e-8);
 }
 assert.deepEqual(changed.map(v=>v.id),['VT334_0000036765-276','VT334_0000036766-277','VT334_0000036774-295','VT334_0000036775-297','VT334_0000036776-299']);
 assert.equal(changed.length,5);
 const protectedHome=data.volumes.find(v=>v.id==='VT334_0000036750-253');assert.ok(protectedHome);assert.equal(resolveRoof(protectedHome).slope,protectedHome.roof.slope);
 for(const v of data.volumes.filter(v=>!BROAD_ROOF_STUDY_IDS.includes(v.id)&&v.id!=='VT334_0000034072-003')){
  const rise=v.roof_point_y==null?null:v.roof_point_y-v.eave_y;
  const expected=rise!==null&&rise>.5&&rise<5&&v.roof.dmax>.5?Math.min(.55,Math.max(.14,rise/v.roof.dmax)):v.roof.slope;
  assert.equal(resolveRoof(v).slope,expected);
 }
 console.log('CIVITA-BROAD-ROOF-SILHOUETTE-STUDY-OK',JSON.stringify(changed));
}

// MAYOR-206: candidate geometry and palette checks.
{
 const {DETACHED_HIP_IDS,planDetachedHip,detachedHipHeight,ordinaryVillagePalette}=await import('../web/civita-buildings.js');
 let areaTotal=0;const area=(a,b,c)=>Math.abs((b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0]))/2;
 for(const id of DETACHED_HIP_IDS){
  const v=data.volumes.find(v=>v.id===id),roof=resolveRoof(v),h=planDetachedHip(v,roof.slope);
  assert.ok(h&&roof.hip&&h.interpretive&&h.rise>0);
  assert.ok(Math.abs(h.triangles.reduce((n,t)=>n+area(...t),0)-v.area_m2)<.25);
  for(const [x,z] of v.ring)assert.ok(Math.abs(detachedHipHeight(h,x,z))<1e-5);
  for(const [x,z] of h.ridge)assert.ok(Math.abs(detachedHipHeight(h,x,z)-h.rise)<1e-5);
  for(const t of h.triangles){assert.ok(t.flat().every(Number.isFinite));assert.ok(area(...t)>0);}
  assert.equal(planDetachedHip({...v,walls:v.walls.map((w,i)=>i===0?[w[0],w[1],3]:w)},roof.slope),null);
  areaTotal+=v.area_m2;
 }
 const ordinary=data.volumes.filter(v=>ordinaryVillagePalette(v));assert.ok(ordinary.length>=40);
 assert.equal(new Set(ordinary.map(v=>JSON.stringify(ordinaryVillagePalette(v)))).size,5);
 for(const id of ['VT334_0000036750-253','VT334_0000034072-003','VT334_0000036776-300','VT334_0000036755-260'])assert.equal(ordinaryVillagePalette(data.volumes.find(v=>v.id===id)),null);
 console.log('CIVITA-DETACHED-HIP-PALETTE-OK',JSON.stringify({roofs:DETACHED_HIP_IDS.length,areaTotal,paletteVolumes:ordinary.length}));
}

// MAYOR-282: bounded roof-point study for emergency envelopes; real source and real Three.
{
 const {planFallbackRoof,finishFallbackEnvelope}=await import('../web/civita-fallback-roof.mjs');
 const {buildSurveyMassingFallback}=await import('../web/town-civita.js');
 const layer=buildSurveyMassingFallback(THREE,data,heightAt);
 const excluded=new Set(['VT334_0000036750-253','VT334_0000036755-260']);
 assert.equal(layer.children.length,data.volumes.filter(v=>!excluded.has(v.id)).length);
 const byId=new Map(data.volumes.map(v=>[v.id,v]));let roofs=0,area=0;
 for(const mesh of layer.children){
  const v=byId.get(mesh.userData.sourceId),study=planFallbackRoof(THREE,v);
  assert.equal(mesh.userData.roofUnknown,true);assert.equal(mesh.userData.physicalCollider,false);
  assert.equal(Boolean(mesh.userData.roofStudy),Boolean(study));
  const p=mesh.geometry.attributes.position,c=mesh.geometry.attributes.color;
  assert.equal(c.count,p.count);assert.ok(Array.from(p.array).every(Number.isFinite));
  mesh.geometry.computeBoundingBox();const bounds=mesh.geometry.boundingBox;
  assert.ok(bounds.max.y<=v.eave_y+(study?.riseM||0)+.001);
  if(study){
   roofs++;area+=study.areaM2;
   assert.ok(study.tops.length>0&&Math.abs(study.areaM2-v.area_m2)<.5);
   for(const tri of study.tops)for(const point of tri)assert.ok(point[1]>=v.eave_y-1e-8&&point[1]<=v.roof_point_y+1e-8);
  }
 }
 assert.ok(roofs>=20&&roofs<layer.children.length);
 const fixture={ring:[[0,0],[6,0],[6,6],[4,6],[4,2],[2,2],[2,6],[0,6]],eave_y:10,roof_point_y:12,roof:{ridge:[3,3,1,0],dmax:3}};
 const study=planFallbackRoof(THREE,fixture);assert.ok(study);assert.ok(Math.abs(study.areaM2-28)<1e-7);
 assert.equal(planFallbackRoof(THREE,{...fixture,roof_point_y:null}),null);
 assert.equal(planFallbackRoof(THREE,{...fixture,roof_point_y:18}),null);
 assert.equal(planFallbackRoof(THREE,{...fixture,roof:{ridge:[3,30,1,0],dmax:3}}),null);
 layer.traverse(o=>o.geometry?.dispose());layer.children[0].material.dispose();
 console.log('CIVITA-FALLBACK-ROOF-STUDY-OK',{envelopes:layer.children.length,roofs,areaM2:area});
}

// MAYOR-350: source-context muted ordinary roofs, protected exceptions unchanged.
{
 const {ordinaryRoofTone}=await import('../web/civita-ordinary-roof-tone.mjs');
 const candidates=data.volumes.filter(v=>ordinaryRoofTone(v));
 assert.ok(candidates.length>=40);
 assert.equal(new Set(candidates.map(v=>JSON.stringify(ordinaryRoofTone(v)))).size,5);
 for(const v of candidates){const t=ordinaryRoofTone(v);assert.deepEqual(t,ordinaryRoofTone(v));assert.ok(t.every(n=>Number.isFinite(n)&&n>=.83&&n<=1.10));assert.ok(Math.max(...t)-Math.min(...t)<=.15);}
 for(const id of ['VT334_0000036750-253','VT334_0000034072-003','VT334_0000036776-300','VT334_0000036755-260'])assert.equal(ordinaryRoofTone(data.volumes.find(v=>v.id===id)),null);
 assert.equal(ordinaryRoofTone({id:'fixture',height_m:1,ring:[[0,0]]}),null);
 assert.equal(ordinaryRoofTone({id:'fixture',height_m:8,ring:[[1000,1000]]}),null);
 console.log('CIVITA-ORDINARY-ROOF-TONE-OK',JSON.stringify({volumes:candidates.length,interpretive:true}));
}

 // MAYOR-376: low ordinary roof underside/fascia, actual source volumes and generated mesh.
 {
 const {planOrdinaryEave}=await import('../web/civita-buildings.js');
 const study=model.layer.userData.ordinaryRoofClosureStudy;
 assert.ok(study.interpretive&&study.volumeCount>0&&study.linearM>0);
 const mesh=model.layer.getObjectByName('civita-ordinary-roof-closure');
 assert.ok(mesh&&mesh.userData.interpretive);
 assert.equal(mesh.geometry.attributes.position.count,12*study.edges.length);
 assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));
 const byId=new Map(data.volumes.map(v=>[v.id,v]));
 for(const rec of study.edges){
  const v=byId.get(rec.volumeId);assert.ok(v&&v.height_m>=2.2&&v.height_m<5.2&&!streetRowEligible(v));
  assert.equal(v.walls[rec.edge][2],null);assert.equal(rec.tiles,0);assert.ok(rec.lengthM>0);
  assert.ok(planOrdinaryEave(v,resolveRoof(v),rec.edge).some(p=>Math.abs(p.length-rec.lengthM)<1e-6));
 }
 for(const id of ['VT334_0000036750-253','VT334_0000034072-003','VT334_0000036776-300','VT334_0000036755-260']){
  const v=byId.get(id);assert.ok(v);for(let i=0;i<v.ring.length;i++)assert.deepEqual(planOrdinaryEave(v,resolveRoof(v),i),[]);
 }
 assert.equal(homed.homeLayer.getObjectByName('civita-ordinary-roof-closure'),undefined);
 console.log('CIVITA-ORDINARY-EAVE-CLOSURE-OK',JSON.stringify({volumes:study.volumeCount,edgeSegments:study.edges.length,linearM:study.linearM,vertices:mesh.geometry.attributes.position.count}));
 }

// MAYOR-415: exact DBGT east-wing topology and bounded original four-window study.
{
 const {planArcangeliFacade,ARCANGELI_FRONT_STUDY}=await import('../web/civita-buildings.js');
 const v=data.volumes.find(q=>q.id===ARCANGELI_FRONT_STUDY.volumeId);
 const main=data.volumes.find(q=>q.id===ALEMANNI_FACADE_REFERENCE.volumeId);
 const rival=data.volumes.find(q=>q.id==='VT334_0000036776-299');
 assert.ok(v&&main&&rival&&v.edifice===main.edifice);
 assert.deepEqual(v.ring[6],main.ring[1]);
 assert.ok(v.eave_y<main.eave_y);
 const study=planArcangeliFacade(v,heightAt);
 assert.ok(study&&study.len>6.8&&study.len<7);
 assert.equal(study.openings.length,4);
 assert.equal(study.openings.filter(o=>o.facadeTier==='ground').length,2);
 assert.equal(study.openings.filter(o=>o.facadeTier==='principal').length,2);
 assert.equal(planArcangeliFacade(rival,heightAt),null);
 assert.equal(planArcangeliFacade(v,()=>NaN),null);
 assert.equal(planFacadeRecesses(v,resolveRoof(v),study.openings,.22).length,4);
 const face=o=>Math.abs((o.x-study.a[0])*(study.b[1]-study.a[1])-(o.z-study.a[1])*(study.b[0]-study.a[0]))/study.len<=1e-6&&Math.cos(o.yaw-study.yaw)>=.999;
 const baseline=planOpenings({...v,id:'unregistered-arcangeli-test'},heightAt);
 const after=planOpenings(v,heightAt);
 assert.deepEqual(after.filter(o=>!face(o)),baseline.filter(o=>!face(o)));
 assert.equal(after.filter(face).length,4);
 assert.ok(after.filter(face).every(o=>o.kind==='window'));
 const actual=model.windows.filter(o=>o.facadeLandmark==='palazzo-arcangeli-candidate');
 assert.equal(actual.length,4);
 assert.ok(actual.every(o=>o.recessDepth===.22));
 console.log('CIVITA-ARCANGELI-FRONT-OK',JSON.stringify({sourceVolume:v.id,edge:study.edge,linearM:study.len,installedWindows:actual.length,interpretive:true}));
}

// MAYOR-416: installed pane matrices must agree with the intended openings.
{
 const audit=model.layer.userData.facadeRecesses.arcangeli;
 assert.equal(audit.planned,4);assert.equal(audit.installed,4);assert.equal(audit.invalid,0);
 assert.equal(audit.identityVerified,false);
 assert.equal(new Set(audit.rows.map(o=>o.index)).size,4);
 assert.deepEqual(audit.rows.map(o=>o.axis+':'+o.tier).sort(),['1:ground','1:principal','2:ground','2:principal']);
 assert.ok(audit.rows.every(o=>o.valid&&o.centerError<.0001&&o.sizeError<.0001));
}
