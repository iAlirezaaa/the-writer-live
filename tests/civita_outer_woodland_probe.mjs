import assert from 'node:assert/strict';
import {woodlandWeight,planOuterWoodland} from '../web/civita-outer-woodland.mjs';
const ext=[-160,-160,160,160],inner=[-32,-32,32,32],flat=()=>10;
const base=planOuterWoodland(ext,inner,()=>1,flat);
const clear=planOuterWoodland(ext,inner,()=>1,flat,{paths:[{points:[[-150,80],[150,80]]}],trees_measured:[[80,80,0]],volumes:[{ring:[[65,65],[95,65],[95,95],[65,95]]}]});
assert.ok(woodlandWeight(58,74,44)>.85);
assert.ok(woodlandWeight(104,112,66)<.85);
assert.ok(woodlandWeight(134,132,84)<.85);
assert.equal(woodlandWeight(58,74,44,0),0);
assert.ok(base.length>0&&base.length<=480);
assert.ok(base.every(p=>Math.abs(p.x)>40||Math.abs(p.z)>40));
assert.ok(clear.every(p=>Math.abs(p.z-80)>=10&&Math.hypot(p.x-80,p.z-80)>=11));
assert.ok(clear.every(p=>!(p.x>=57&&p.x<=103&&p.z>=57&&p.z<=103)));
assert.equal(planOuterWoodland(ext,inner,()=>0,flat).length,0);
assert.equal(planOuterWoodland(ext,inner,()=>1,x=>x).length,0);
assert.equal(planOuterWoodland(ext,inner,()=>1,()=>NaN).length,0);
assert.ok(base.every(p=>p.lobes.length===3&&p.lobes.every(l=>l.ground===10&&l.y-l.sy<=10)));
assert.deepEqual(base,planOuterWoodland(ext,inner,()=>1,flat));
assert.equal(planOuterWoodland(ext,inner,()=>1,flat,{},3).length,3);
console.log('CIVITA-OUTER-WOODLAND-PROXY-OK',{base:base.length,clear:clear.length});

await import('./civita_outer_woodland_contact_probe.mjs');

// MAYOR-323: registered route geometry and OSM offset protect outer patches.
const diag={},walks={osm_offset:[0,16],routes:[{points:[[-150,96,6],[150,96,6]]}]};
const registered=planOuterWoodland(ext,inner,()=>1,flat,{paths:[{points:[[-150,64],[150,64]]}]},480,walks,diag);
assert.ok(registered.length>0&&diag.registeredRouteSegments===1&&diag.registeredRouteRejected>0);
assert.ok(registered.every(p=>Math.abs(p.z-80)>=10&&Math.abs(p.z-96)>=12));
const {planSideAprons}=await import('../web/civita-outer-woodland.mjs');
const ee=[-440,-250,300,300],ii=[-440,-110,180,170],dd={volumes:[{base_y:30,ring:[[145,130],[165,130],[165,150],[145,150]]},{base_y:30,ring:[[30,130],[50,130],[50,150],[30,150]]}]},ww={osm_offset:[0,0],routes:[{points:[[200,170,6],[260,170,6]]}]};
const side=planSideAprons(ee,ii,()=>1,flat,dd,ww);
assert.ok(side.east.cells.length>0&&side.south.cells.length>0);
assert.ok(side.east.cells.every(c=>c.x>=182&&c.x+c.step<=270&&c.z+c.step<=170));
assert.ok(side.south.cells.every(c=>c.z>=172&&c.z+c.step<=260&&c.x+c.step<=180));
for(const q of Object.values(side)){assert.equal(q.areaM2,q.cells.reduce((s,c)=>s+c.step*c.step,0));assert.equal(q.areaM2,q.coarseCells*100+q.fineCells*25);}
assert.equal(planSideAprons(ee,ii,()=>.91,flat,dd,ww).east.cells.length,0);
assert.equal(planSideAprons(ee,ii,()=>1,flat,dd,{}).south.cells.length,0);
console.log('CIVITA-OUTER-SIDE-APRON-OK',{east:side.east.areaM2,south:side.south.areaM2,routeRejects:diag.registeredRouteRejected});

// MAYOR-324: bands do not overlap earlier north/east/south or fine DEM.
const {planOuterCorridors,smoothOuterLobeNormals}=await import('../web/civita-outer-woodland.mjs');
const whole=[-600,-300,300,300],fine=[-440,-110,180,170],
 westData={volumes:[{base_y:30,ring:[[-405,-10],[-395,-10],[-395,10],[-405,10]]},{base_y:30,ring:[[-180,-80],[-160,-80],[-160,-60],[-180,-60]]},{base_y:30,ring:[[145,130],[165,130],[165,150],[145,150]]},{base_y:30,ring:[[145,-90],[165,-90],[165,-70],[145,-70]]}]};
const corridor=planOuterCorridors(whole,fine,()=>1,flat,westData,ww);
assert.deepEqual(Object.keys(corridor),['northWest','northEast','west','southWest','southEast']);
assert.ok(corridor.west.areaM2>0&&corridor.northWest.areaM2>0&&corridor.southEast.areaM2>0);
const old=[...(planSideAprons(whole,fine,()=>1,flat,westData,ww).east.cells),...(planSideAprons(whole,fine,()=>1,flat,westData,ww).south.cells)];
const all=[...old,...Object.values(corridor).flatMap(c=>c.cells)],seen=new Set();
for(const c of all)for(let x=c.x;x<c.x+c.step;x+=5)for(let z=c.z;z<c.z+c.step;z+=5){const k=x+','+z;assert.ok(!seen.has(k),'outer cells overlap');seen.add(k);}
for(const s of Object.values(corridor))assert.equal(s.areaM2,s.cells.reduce((sum,c)=>sum+c.step*c.step,0));
assert.ok(Object.values(planOuterCorridors(whole,fine,()=>0,flat,westData,ww)).every(c=>!c.cells.length));
assert.ok(Object.values(planOuterCorridors(whole,fine,()=>1,flat,westData,{})).every(c=>!c.cells.length));
const v=[0,0,0, 1,0,0, 0,1,0, 0,0,0, 0,1,0, 0,0,1];
const normals=smoothOuterLobeNormals(v,18);
assert.equal(normals.length,v.length);
assert.deepEqual(normals.slice(0,3),normals.slice(9,12));
assert.ok(normals[0]>.7&&normals[2]>.7);
for(let i=0;i<normals.length;i+=3)assert.ok(Math.abs(Math.hypot(...normals.slice(i,i+3))-1)<1e-8);
assert.deepEqual(smoothOuterLobeNormals([0,0,0,0,0,0,0,0,0],9),[0,1,0,0,1,0,0,1,0]);
assert.throws(()=>smoothOuterLobeNormals(v,10));
console.log('CIVITA-OUTER-CORRIDORS-OK',Object.fromEntries(Object.entries(corridor).map(([k,c])=>[k,c.areaM2])));

// MAYOR-325: all eight regions reuse the same two exact clearance indices per assembly.
{
 const {createApronRouteCache,northApronVertices,refineNorthApron}=await import('../web/civita-outer-woodland.mjs');
 const cache=createApronRouteCache(westData,ww);
 assert.deepEqual(planSideAprons(whole,fine,()=>1,flat,westData,ww,[],cache),planSideAprons(whole,fine,()=>1,flat,westData,ww));
 assert.deepEqual(planOuterCorridors(whole,fine,()=>1,flat,westData,ww,[],cache),corridor);
 assert.deepEqual(refineNorthApron(whole,fine,()=>1,flat,westData,ww,[],null,cache),refineNorthApron(whole,fine,()=>1,flat,westData,ww));
 assert.equal(cache.builds,2);assert.equal(cache.forStep(5),cache.forStep(5));assert.throws(()=>cache.forStep(3));
 const verts=northApronVertices(corridor.west.cells),n=smoothOuterLobeNormals(verts,verts.length),seen=new Map();
 assert.equal(n.length,verts.length);
 for(let i=0;i<verts.length;i+=3){const k=verts.slice(i,i+3).map(v=>Math.round(v*1e6)).join(',');const value=n.slice(i,i+3);assert.ok(Math.abs(Math.hypot(...value)-1)<1e-8);if(seen.has(k))assert.deepEqual(value,seen.get(k));seen.set(k,value);}
 console.log('CIVITA-APRON-CONTINUITY-OK',{routeIndexBuilds:cache.builds,vertices:verts.length/3});
}

// MAYOR-326: original footprint, additional real drape/height samples, shared border and bounded lift.
{
 const {refinedApronSurface,northApronVertices}=await import('../web/civita-outer-woodland.mjs');
 const cell=(x,z,step)=>({x,z,step,points:[[0,0],[0,step/2],[0,step],[step/2,step],[step,step],[step,step/2],[step,0],[step/2,0],[step/2,step/2]].map(([a,b])=>[x+a,10,z+b])});
 const coarse=cell(0,0,10),fine=cell(10,0,5),r=refinedApronSurface([coarse,fine],flat,()=>1);
 assert.equal(r.refinedCells,2);assert.equal(r.fallbackCells,0);assert.equal(r.refinedAreaM2,125);assert.equal(r.triangles,40);
 const v=r.positions;let max=0;for(let i=0;i<v.length;i+=3){assert.ok(v.slice(i,i+3).every(Number.isFinite));assert.ok(v[i]>=0&&v[i]<=15&&v[i+2]>=0&&v[i+2]<=10);assert.ok(v[i+1]>=10.035-1e-8&&v[i+1]<=10.65+1e-8);if(v[i]===10)assert.ok(Math.abs(v[i+1]-10.035)<1e-8);max=Math.max(max,v[i+1]);}
 assert.ok(Math.abs(max-10.65)<1e-8);
 for(const result of [refinedApronSurface([coarse],flat,(x,z)=>x===2.5&&z===2.5?.91:1),refinedApronSurface([coarse],(x,z)=>x===2.5&&z===2.5?NaN:10,()=>1),refinedApronSurface([coarse],(x,z)=>x===2.5&&z===2.5?30:10,()=>1)]){assert.equal(result.refinedCells,0);assert.equal(result.fallbackCells,1);assert.deepEqual(result.positions,northApronVertices([coarse]));}
 const empty=refinedApronSurface([],flat,()=>1);assert.equal(empty.triangles,0);
 console.log('CIVITA-APRON-RELIEF-OK',{syntheticAreaM2:r.refinedAreaM2,triangles:r.triangles});
}

// MAYOR-327: exact registration to the outer terrain UV, no invented texture.
{
 const {apronDrapeUV,outerProxyColour}=await import('../web/civita-outer-woodland.mjs');
 assert.deepEqual(apronDrapeUV([-100,5,-40,100,5,60,0,5,10],[-100,-40,100,60]),[0,1,1,0,.5,.5]);
 assert.throws(()=>apronDrapeUV([101,5,0],[-100,-40,100,60]),RangeError);
 assert.throws(()=>apronDrapeUV([0,0,0],[0,0,0,10]),RangeError);
 assert.throws(()=>apronDrapeUV([NaN,5,0],[-100,-40,100,60]),RangeError);
 assert.equal(outerProxyColour(-1,60,30),null);
 const c=outerProxyColour(58,74,44);assert.ok(c[1]>c[0]&&c[0]>c[2]&&c.every(x=>x>=0&&x<=1));
 assert.notDeepEqual(c,outerProxyColour(80,110,60));
 console.log('CIVITA-APRON-DRAPE-OK');
}

// MAYOR-328: same material identity and allocation-free pixel indexing preserve source admission.
{
 const {requireApronTerrainMaterial,outerDrapePixelIndex}=await import('../web/civita-outer-woodland.mjs');
 const texture={},shader=()=>{},material={map:texture,onBeforeCompile:shader};
 assert.equal(requireApronTerrainMaterial(material,texture),material);
 assert.throws(()=>requireApronTerrainMaterial({...material,map:{}},texture));
 assert.throws(()=>requireApronTerrainMaterial({map:texture},texture));
 const e=[-100,-40,100,60];
 assert.equal(outerDrapePixelIndex(-100,-40,e,4,2),0);
 assert.equal(outerDrapePixelIndex(100,60,e,4,2),28);
 assert.equal(outerDrapePixelIndex(0,10,e,4,2),24);
 assert.equal(outerDrapePixelIndex(101,10,e,4,2),-1);
 assert.equal(outerDrapePixelIndex(NaN,10,e,4,2),-1);
 assert.equal(outerDrapePixelIndex(0,10,e,0,2),-1);
 console.log('CIVITA-APRON-TERRAIN-MATERIAL-OK');
}

// MAYOR-329: on the source's b-c diagonal a saddle must not intersect the relief.
{
 const {refinedApronSurface,chooseOuterPatchMesh}=await import('../web/civita-outer-woodland.mjs');
 const h=(x,z)=>Math.max(0,(x+z-10)*.3);
 const cell={x:0,z:0,step:10,points:[[0,0],[0,5],[0,10],[5,10],[10,10],[10,5],[10,0],[5,0],[5,5]].map(([x,z])=>[x,h(x,z),z])};
 const r=refinedApronSurface([cell],h,()=>1);assert.equal(r.refinedCells,1);assert.equal(r.triangles,32);
 for(let i=0;i<r.positions.length;i+=9){const a=r.positions.slice(i,i+3),b=r.positions.slice(i+3,i+6),c=r.positions.slice(i+6,i+9);const sides=[a,b,c].map(p=>p[0]+p[2]-10);assert.ok(Math.min(...sides)>=-1e-8||Math.max(...sides)<=1e-8,'triangle crosses DEM fold');for(const u of [0,.25,.5,.75,1])for(const v of [0,.25,.5,.75,1])if(u+v<=1){const p=a.map((n,k)=>n*(1-u-v)+b[k]*u+c[k]*v);assert.ok(p[1]-h(p[0],p[2])>=.035-1e-8);}}
 const l={x:0,z:0,ground:10,y:10.62,yaw:0,sx:3,sy:1.5,sz:3},patch={lobes:[l,l,l]},coarse=[0,-1,0,1,0,0,0,1,0],detail=[...coarse,0,0,1,0,1,0,1,0,0];
 assert.equal(chooseOuterPatchMesh(patch,coarse,detail,flat,()=>1).refined,true);
 const fallback=chooseOuterPatchMesh(patch,coarse,detail,flat,(x,z)=>z>2?.8:1);assert.equal(fallback.refined,false);assert.equal(fallback.verticesPerLobe,coarse.length);
 assert.equal(chooseOuterPatchMesh(patch,coarse,detail,flat,()=>.8),null);
 console.log('CIVITA-APRON-DIAGONAL-CROWN-FALLBACK-OK');
}

// MAYOR-341: preserve old bands, fill only source-screened residual cells.
{
 const {planResidualApron,refineNorthApron,planSideAprons,planOuterCorridors,createApronRouteCache}=await import('../web/civita-outer-woodland.mjs');
 const e=[-350,-350,350,350],i=[-100,-100,100,100],
 d={volumes:[{base_y:30,ring:[[-95,-95],[-85,-95],[-85,-85],[-95,-85]]}],trees_measured:[[-180,-130,10]],trees_scattered:[[-190,-140,10]]},
 w={routes:[{points:[[-160,-230,6],[-160,-105,6]]}]},crowns=[{x:-205,z:-125,radius:6}];
 const cache=createApronRouteCache(d,w);
 const old=[{x:-200,z:-150,step:5},...refineNorthApron(e,i,()=>1,flat,d,w,crowns,null,cache).cells,...Object.values(planSideAprons(e,i,()=>1,flat,d,w,crowns,cache)).flatMap(q=>q.cells),...Object.values(planOuterCorridors(e,i,()=>1,flat,d,w,crowns,cache)).flatMap(q=>q.cells)];
 const q=planResidualApron(e,i,()=>1,flat,d,w,crowns,old,cache);
 assert.ok(q.areaM2>0);assert.equal(q.areaM2,q.coarseCells*100+q.fineCells*25);assert.equal(cache.builds,2);
 const seen=new Set(),add=(c,check)=>{for(let x=c.x;x<c.x+c.step;x+=5)for(let z=c.z;z<c.z+c.step;z+=5){const key=x+','+z;if(check)assert.ok(!seen.has(key),'residual overlap');seen.add(key);}};
 old.forEach(c=>add(c,false));q.cells.forEach(c=>add(c,true));
 for(const c of q.cells){const x=c.x+c.step/2,z=c.z+c.step/2,pad=Math.SQRT2*c.step/2;const rz=Math.max(-230,Math.min(-105,z));assert.ok(Math.hypot(x+160,z-rz)>=6+pad-1e-8);assert.ok(Math.hypot(x+180,z+130)>=pad+.55&&Math.hypot(x+190,z+140)>=pad+.55);assert.ok(Math.hypot(x+205,z+125)>=pad+6);assert.ok(c.x+c.step<=i[0]-2||c.x>=i[2]+2||c.z+c.step<=i[1]-2||c.z>=i[3]+2);}
 assert.equal(planResidualApron(e,i,()=>.91,flat,d,w,[],old).areaM2,0);
 assert.equal(planResidualApron(e,i,()=>1,()=>29,d,w,[],old).areaM2,0);
 assert.equal(planResidualApron(e,i,()=>1,flat,d,{},[],old).areaM2,0);
 assert.equal(planResidualApron(e,i,()=>1,flat,d,w,[],[{x:.1,z:0,step:5}]).reason,'unaligned-existing');
 console.log('CIVITA-RESIDUAL-APRON-OK',{syntheticAreaM2:q.areaM2,coarse:q.coarseCells,fine:q.fineCells,old:old.length});
}

// Real-source guard: the full VT334 has 510 volumes, not all in the inner city.
{
 const {readFile}=await import('node:fs/promises');
 const {residualApronBounds}=await import('../web/civita-outer-woodland.mjs');
 const data=JSON.parse(await readFile(new URL('../web/data/civita-dbt.json',import.meta.url),'utf8'));
 const scope=residualApronBounds(data.dem.outer.extent,data.dem.inner.extent,data);
 assert.equal(scope.localVolumes,61);
 assert.equal(scope.candidateGridCells,7920);
 assert.ok(scope.candidateGridCells<20000);
 assert.deepEqual(residualApronBounds(data.dem.outer.extent,data.dem.inner.extent,{volumes:[]}),null);
 console.log('CIVITA-RESIDUAL-REAL-SCOPE-OK',scope);
}
